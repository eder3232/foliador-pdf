// Cliente del Web Worker (lado de la página). Solo se usa en el navegador.
import type { FolioConfig } from "@/lib/folio/config";
import type { Recursos } from "./pagina";
import type { PedidoWorker, Progreso, RespuestaWorker } from "./protocolo";

/** Pedido sin id (lo asigna `conectar`), conservando cada variante de la unión. */
type SinId<T> = T extends unknown ? Omit<T, "id"> : never;

type Pendiente = {
  resolver: (r: RespuestaWorker) => void;
  rechazar: (e: Error) => void;
  alProgreso?: (progreso: Progreso) => void;
};

/** Distribuye pedido-respuesta por id sobre un worker. */
function conectar() {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  const pendientes = new Map<number, Pendiente>();
  let siguiente = 1;
  worker.onmessage = (e: MessageEvent<RespuestaWorker>) => {
    const r = e.data;
    const p = pendientes.get(r.id);
    if (!p) return; // pedido abandonado
    if (r.tipo === "progreso") return p.alProgreso?.(r.progreso);
    pendientes.delete(r.id);
    if (r.tipo === "error") p.rechazar(new Error(r.mensaje));
    else p.resolver(r);
  };
  worker.onerror = (e) => {
    const error = new Error(e.message || "Falló el proceso en segundo plano");
    for (const p of pendientes.values()) p.rechazar(error);
    pendientes.clear();
  };
  return {
    pedir(
      pedido: SinId<PedidoWorker>,
      transferir: Transferable[] = [],
      alProgreso?: Pendiente["alProgreso"],
    ): Promise<RespuestaWorker> {
      const id = siguiente++;
      return new Promise((resolver, rechazar) => {
        pendientes.set(id, { resolver, rechazar, alProgreso });
        worker.postMessage({ ...pedido, id } as PedidoWorker, transferir);
      });
    },
    terminar() {
      worker.terminate();
      const error = new Error("Cancelado");
      for (const p of pendientes.values()) p.rechazar(error);
      pendientes.clear();
    },
  };
}

/** Worker de larga vida que mantiene el PDF abierto para las vistas previas. */
export interface ClienteVisor {
  cargar(bytes: ArrayBuffer): Promise<{ paginas: number; escaneado: boolean }>;
  previsualizar(
    indice: number,
    config: FolioConfig,
    semilla: number,
    recursos?: Recursos,
  ): Promise<Uint8Array>;
  terminar(): void;
}

export function crearClienteVisor(): ClienteVisor {
  const c = conectar();
  return {
    async cargar(bytes) {
      const copia = bytes.slice(0);
      const r = await c.pedir({ tipo: "cargar", bytes: copia }, [copia]);
      if (r.tipo !== "cargado") throw new Error("Respuesta inesperada");
      return { paginas: r.paginas, escaneado: r.escaneado };
    },
    async previsualizar(indice, config, semilla, recursos = {}) {
      const r = await c.pedir({
        tipo: "previsualizar",
        indice,
        config,
        semilla,
        recursos,
      });
      if (r.tipo !== "previa") throw new Error("Respuesta inesperada");
      return r.bytes;
    },
    terminar: c.terminar,
  };
}

/** Folia el documento completo en un worker propio; `cancelar` lo termina en el acto. */
export function procesarEnSegundoPlano(
  bytes: ArrayBuffer,
  config: FolioConfig,
  semilla: number,
  alProgreso: (progreso: Progreso) => void,
  recursos: Recursos = {},
): { resultado: Promise<Uint8Array>; cancelar: () => void } {
  const c = conectar();
  const copia = bytes.slice(0);
  const resultado = c
    .pedir(
      { tipo: "procesar", bytes: copia, config, semilla, recursos },
      [copia],
      alProgreso,
    )
    .then((r) => {
      if (r.tipo !== "procesado") throw new Error("Respuesta inesperada");
      return r.bytes;
    })
    .finally(() => c.terminar());
  return { resultado, cancelar: c.terminar };
}
