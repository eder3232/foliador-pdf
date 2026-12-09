// Test basado en modelo de la máquina (ADR 0001, spec 0001): secuencias de eventos al azar,
// con workers simulados que el test resuelve o hace fallar cuando quiere. Protege que la app
// nunca quede colgada en "cargando" o "procesando" (bug de foliador-vite), que cancelar
// vuelva a "listo" y que no queden workers abiertos.
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor, fromPromise } from "xstate";
import { folioConfigSchema } from "@/lib/folio/config";
import type { ClienteVisor } from "@/lib/pdf/cliente";
import type { Progreso } from "@/lib/pdf/protocolo";
import {
  cargarArchivoCon,
  estadoArchivo,
  foliadorMachine,
  procesarCon,
} from "./foliador";

class VisorFalso implements ClienteVisor {
  terminado = false;
  private carga?: {
    resolver: (r: { paginas: number; escaneado: boolean }) => void;
    rechazar: (e: Error) => void;
  };
  cargando = false;
  cargar() {
    this.cargando = true;
    return new Promise<{ paginas: number; escaneado: boolean }>(
      (resolver, rechazar) => (this.carga = { resolver, rechazar }),
    );
  }
  terminarCarga(ok: boolean) {
    if (!this.cargando) return;
    this.cargando = false;
    if (ok) this.carga!.resolver({ paginas: 3, escaneado: true });
    else this.carga!.rechazar(new Error("dañado"));
  }
  previsualizar() {
    return this.terminado
      ? Promise.reject(new Error("worker cerrado"))
      : Promise.resolve(new Uint8Array([1]));
  }
  terminar() {
    this.terminado = true;
    if (this.cargando) this.terminarCarga(false);
  }
}

interface TrabajoFalso {
  vivo: boolean;
  resolver: (b: Uint8Array) => void;
  rechazar: (e: Error) => void;
  alProgreso: (p: Progreso) => void;
}

function entorno() {
  const visores: VisorFalso[] = [];
  const trabajos: TrabajoFalso[] = [];
  const maquina = foliadorMachine.provide({
    actors: {
      cargarArchivo: cargarArchivoCon(() => {
        const v = new VisorFalso();
        visores.push(v);
        return v;
      }),
      procesar: procesarCon((_bytes, _config, _semilla, alProgreso) => {
        let t!: TrabajoFalso;
        const resultado = new Promise<Uint8Array>((resolver, rechazar) => {
          t = { vivo: true, resolver, rechazar, alProgreso };
        });
        trabajos.push(t);
        void resultado.then(
          () => (t.vivo = false),
          () => (t.vivo = false),
        );
        return {
          resultado,
          cancelar: () => t.rechazar(new Error("Cancelado")),
        };
      }),
      previsualizar: fromPromise(({ input }) =>
        input.visor.previsualizar(input.indice, input.config, input.semilla),
      ),
    },
    delays: { espera: 0 },
  });
  return {
    actor: createActor(maquina),
    visores,
    trabajos,
  };
}

type Entorno = ReturnType<typeof entorno>;
type Paso = { nombre: string; hacer: (e: Entorno) => void };

const archivo = (ok: boolean) => ({
  name: "expediente.pdf",
  arrayBuffer: () =>
    ok
      ? Promise.resolve(new ArrayBuffer(8))
      : Promise.reject(new Error("no se pudo leer")),
});
const ultimo = <T>(xs: T[], p: (x: T) => boolean) => [...xs].reverse().find(p);

// Orden: cargar, terminarCarga, config, regenerar, página, procesar, cancelar, progreso,
// terminarProceso. Los pesos favorecen avanzar el flujo para llegar seguido a "procesando".
const PESOS = [2, 4, 2, 1, 1, 4, 3, 1, 2];
const pasos: fc.Arbitrary<Paso>[] = [
  fc.boolean().map((ok) => ({
    nombre: `cargar(${ok})`,
    hacer: (e) =>
      e.actor.send({ type: "ARCHIVO.CARGAR", archivo: archivo(ok) }),
  })),
  fc.boolean().map((ok) => ({
    nombre: `terminarCarga(${ok})`,
    hacer: (e) => ultimo(e.visores, (v) => v.cargando)?.terminarCarga(ok),
  })),
  fc
    .oneof(fc.integer({ min: 6, max: 72 }), fc.constant(500))
    .map((tamanoPt) => ({
      nombre: `config(${tamanoPt})`,
      hacer: (e) =>
        e.actor.send({ type: "CONFIG.CAMBIAR", cambio: { tamanoPt } }),
    })),
  fc.constant({
    nombre: "regenerar",
    hacer: (e: Entorno) => e.actor.send({ type: "REGENERAR" }),
  }),
  fc.integer({ min: -1, max: 4 }).map((indice) => ({
    nombre: `pagina(${indice})`,
    hacer: (e: Entorno) => e.actor.send({ type: "PAGINA.IR", indice }),
  })),
  fc.constant({
    nombre: "procesar",
    hacer: (e: Entorno) => e.actor.send({ type: "PROCESAR" }),
  }),
  fc.constant({
    nombre: "cancelar",
    hacer: (e: Entorno) => e.actor.send({ type: "CANCELAR" }),
  }),
  fc.constant({
    nombre: "progreso",
    hacer: (e: Entorno) =>
      ultimo(e.trabajos, (t) => t.vivo)?.alProgreso({
        fase: "foliando",
        hechas: 1,
        total: 3,
      }),
  }),
  fc.boolean().map((ok) => ({
    nombre: `terminarProceso(${ok})`,
    hacer: (e: Entorno) => {
      const t = ultimo(e.trabajos, (x) => x.vivo);
      if (ok) t?.resolver(new Uint8Array([9]));
      else t?.rechazar(new Error("falló"));
    },
  })),
];

/** Deja correr promesas y temporizadores pendientes (simulados: no espera tiempo real). */
const vaciar = () => vi.runAllTimersAsync();

const estadoDe = (actor: Entorno["actor"]) =>
  estadoArchivo(actor.getSnapshot());

function comprobarInvariantes({ actor, visores, trabajos }: Entorno) {
  const s = actor.getSnapshot();
  const estado = estadoArchivo(s);
  const abiertos = visores.filter((v) => !v.terminado);
  const vivos = trabajos.filter((t) => t.vivo);

  // Nunca colgado: en "cargando" hay una carga en curso; en "procesando", un trabajo vivo.
  if (estado === "cargando")
    expect(abiertos.filter((v) => v.cargando)).toHaveLength(1);
  expect(vivos).toHaveLength(estado === "procesando" ? 1 : 0);
  // Sin workers abiertos de más: solo el del archivo actual (o el que lo está cargando).
  expect(abiertos.length).toBeLessThanOrEqual(1);
  if (s.context.archivo) expect(abiertos).toEqual([s.context.archivo.visor]);
  else if (estado !== "cargando") expect(abiertos).toHaveLength(0);
  // Hay resultado para descargar si y solo si se terminó.
  expect(s.context.resultado !== undefined).toBe(estado === "terminado");
  // Los cambios inválidos de configuración se ignoran.
  expect(folioConfigSchema.safeParse(s.context.config).success).toBe(true);
}

describe("máquina del foliador", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ninguna secuencia de eventos la deja colgada ni con workers abiertos", async () => {
    let cancelaciones = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.oneof(
            ...pasos.map((arbitrary, i) => ({ arbitrary, weight: PESOS[i] })),
          ),
          { minLength: 4, maxLength: 30, size: "max" },
        ),
        async (secuencia) => {
          const e = entorno();
          e.actor.start();
          for (const paso of secuencia) {
            const antes = estadoDe(e.actor);
            paso.hacer(e);
            await vaciar();
            comprobarInvariantes(e);
            if (paso.nombre === "cancelar" && antes === "procesando") {
              expect(estadoDe(e.actor)).toBe("listo");
              cancelaciones++;
            }
          }
          e.actor.stop();
          await vaciar();
          expect(e.visores.every((v) => v.terminado)).toBe(true);
          expect(e.trabajos.every((t) => !t.vivo)).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
    // Que la comprobación de "cancelar" no quede sin ejercitar por azar.
    expect(cancelaciones).toBeGreaterThan(0);
  });
});
