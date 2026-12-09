// Máquina principal de la app (ADR 0001, spec 0001). Solo orquesta: el cálculo vive en
// src/lib/folio y el trabajo con PDF en el worker.
import {
  and,
  assign,
  fromCallback,
  fromPromise,
  not,
  raise,
  setup,
  stateIn,
} from "xstate";
import {
  CONFIG_POR_DEFECTO,
  cambioConfigSchema,
  type FolioConfig,
} from "@/lib/folio/config";
import { nuevaSemilla } from "@/lib/folio/random";
import type { PerfilLetra } from "@/lib/folio/styles/manuscrito";
import type { Recursos } from "@/lib/pdf/pagina";
import type { Progreso } from "@/lib/pdf/protocolo";
import {
  crearClienteVisor,
  procesarEnSegundoPlano,
  type ClienteVisor,
} from "@/lib/pdf/cliente";

/** Lo mínimo que se necesita de un `File`. */
export interface ArchivoElegido {
  name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface ArchivoCargado {
  nombre: string;
  bytes: ArrayBuffer;
  paginas: number;
  /** Si parece un escaneo (spec 0004: sobre un PDF nacido digital se avisa). */
  escaneado: boolean;
  visor: ClienteVisor;
}

export interface Contexto {
  config: FolioConfig;
  /** Perfil de letra propia guardado en este navegador (spec 0005), si hay. */
  perfil?: PerfilLetra;
  semilla: number;
  seleccionado?: ArchivoElegido;
  archivo?: ArchivoCargado;
  pagina: number;
  previa?: Uint8Array;
  errorPrevia?: string;
  progreso?: Progreso;
  resultado?: Uint8Array;
  error?: string;
}

export type Evento =
  | { type: "ARCHIVO.CARGAR"; archivo: ArchivoElegido }
  | { type: "CONFIG.CAMBIAR"; cambio: unknown }
  | { type: "PERFIL.CAMBIAR"; perfil: PerfilLetra | undefined }
  | { type: "REGENERAR" }
  | { type: "PAGINA.IR"; indice: number }
  | { type: "PROCESAR" }
  | { type: "CANCELAR" }
  | { type: "VISTA.PEDIR" }
  | { type: "PROGRESO"; progreso: Progreso }
  | { type: "PROCESO.LISTO"; bytes: Uint8Array }
  | { type: "PROCESO.FALLO"; mensaje: string };

/** Estado de la región "archivo", aplanado ("listo" en vez de { abierto: "listo" }). */
export type EstadoArchivo =
  | "sinArchivo"
  | "cargando"
  | "errorCarga"
  | "listo"
  | "procesando"
  | "terminado"
  | "errorProceso";

export function estadoArchivo(s: { value: unknown }): EstadoArchivo {
  const v = (s.value as { archivo: EstadoArchivo | { abierto: EstadoArchivo } })
    .archivo;
  return typeof v === "string" ? v : v.abierto;
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Lee el archivo y lo abre en un worker de vista previa; si se abandona, cierra el worker. */
export function cargarArchivoCon(crearVisor: () => ClienteVisor) {
  return fromPromise<ArchivoCargado, { archivo: ArchivoElegido }>(
    async ({ input, signal }) => {
      const bytes = await input.archivo.arrayBuffer();
      if (signal.aborted) throw new Error("Cancelado");
      const visor = crearVisor();
      signal.addEventListener("abort", () => visor.terminar(), { once: true });
      try {
        const { paginas, escaneado } = await visor.cargar(bytes);
        return { nombre: input.archivo.name, bytes, paginas, escaneado, visor };
      } catch (e) {
        visor.terminar();
        throw e;
      }
    },
  );
}

/** Folia en un worker propio; al salir del estado (cancelar, nuevo archivo) se termina. */
export function procesarCon(procesar: typeof procesarEnSegundoPlano) {
  return fromCallback<
    Evento,
    {
      bytes: ArrayBuffer;
      config: FolioConfig;
      semilla: number;
      recursos: Recursos;
    }
  >(({ input, sendBack }) => {
    let vivo = true;
    const trabajo = procesar(
      input.bytes,
      input.config,
      input.semilla,
      (progreso) => {
        if (vivo) sendBack({ type: "PROGRESO", progreso });
      },
      input.recursos,
    );
    trabajo.resultado.then(
      (bytes) => vivo && sendBack({ type: "PROCESO.LISTO", bytes }),
      (e: unknown) =>
        vivo && sendBack({ type: "PROCESO.FALLO", mensaje: mensaje(e) }),
    );
    return () => {
      vivo = false;
      trabajo.cancelar();
    };
  });
}

/**
 * Dueño del worker de vista previa mientras hay un archivo abierto. XState siempre detiene
 * a los actores invocados (al cambiar de estado o al detener la máquina), así que su
 * limpieza es el único lugar seguro para cerrar el worker.
 */
const mantenerVisor = fromCallback<Evento, { visor: ClienteVisor }>(
  ({ input }) =>
    () =>
      input.visor.terminar(),
);

const previsualizar = fromPromise<
  Uint8Array,
  {
    visor: ClienteVisor;
    indice: number;
    config: FolioConfig;
    semilla: number;
    recursos: Recursos;
  }
>(({ input }) =>
  input.visor.previsualizar(
    input.indice,
    input.config,
    input.semilla,
    input.recursos,
  ),
);

/** Solo lo que el estilo elegido usa (el perfil viaja al worker solo con "mi letra"). */
const recursosDe = (c: Contexto): Recursos =>
  c.config.estilo === "manuscrito" && c.config.letra === "propia"
    ? { perfil: c.perfil }
    : {};

export const foliadorMachine = setup({
  types: {
    context: {} as Contexto,
    events: {} as Evento,
  },
  actors: {
    cargarArchivo: cargarArchivoCon(crearClienteVisor),
    procesar: procesarCon(procesarEnSegundoPlano),
    mantenerVisor,
    previsualizar,
  },
  guards: {
    usaLetraPropia: ({ context }) =>
      context.config.estilo === "manuscrito" &&
      context.config.letra === "propia",
    cambioValido: ({ event }) =>
      event.type === "CONFIG.CAMBIAR" &&
      cambioConfigSchema.safeParse(event.cambio).success,
    hayArchivo: ({ context }) => context.archivo !== undefined,
    paginaValida: ({ context, event }) =>
      event.type === "PAGINA.IR" &&
      context.archivo !== undefined &&
      Number.isInteger(event.indice) &&
      event.indice >= 0 &&
      event.indice < context.archivo.paginas,
  },
  actions: {
    aplicarCambio: assign({
      config: ({ context, event }) =>
        event.type === "CONFIG.CAMBIAR"
          ? { ...context.config, ...cambioConfigSchema.parse(event.cambio) }
          : context.config,
    }),
    sortearSemilla: assign({ semilla: () => nuevaSemilla() }),
    descartarResultado: assign({
      resultado: undefined,
      progreso: undefined,
      error: undefined,
    }),
  },
  delays: {
    /** Agrupa cambios seguidos (p. ej. al arrastrar un control) en un solo pedido. */
    espera: 150,
  },
}).createMachine({
  id: "foliador",
  type: "parallel",
  context: () => ({
    config: CONFIG_POR_DEFECTO,
    // La semilla se sortea al cargar cada archivo (en un evento: Next prerenderiza este
    // estado inicial y no admite valores al azar ahí).
    semilla: 0,
    pagina: 0,
  }),
  on: {
    "PERFIL.CAMBIAR": {
      actions: assign({ perfil: ({ event }) => event.perfil }),
    },
    "ARCHIVO.CARGAR": {
      target: [".archivo.cargando", ".vistaPrevia.inactiva"],
      actions: assign({
        semilla: () => nuevaSemilla(),
        seleccionado: ({ event }) => event.archivo,
        archivo: undefined,
        pagina: 0,
        previa: undefined,
        errorPrevia: undefined,
        resultado: undefined,
        progreso: undefined,
        error: undefined,
      }),
    },
  },
  states: {
    archivo: {
      initial: "sinArchivo",
      on: {
        "CONFIG.CAMBIAR": { guard: "cambioValido", actions: "aplicarCambio" },
        REGENERAR: { actions: "sortearSemilla" },
      },
      states: {
        sinArchivo: {},
        cargando: {
          invoke: {
            src: "cargarArchivo",
            input: ({ context }) => ({ archivo: context.seleccionado! }),
            onDone: {
              target: "abierto",
              actions: [
                assign({
                  archivo: ({ event }) => event.output,
                  seleccionado: undefined,
                }),
                raise({ type: "VISTA.PEDIR" }),
              ],
            },
            onError: {
              target: "errorCarga",
              actions: assign({
                error: ({ event }) => mensaje(event.error),
                seleccionado: undefined,
              }),
            },
          },
        },
        errorCarga: {},
        abierto: {
          invoke: {
            src: "mantenerVisor",
            input: ({ context }) => ({ visor: context.archivo!.visor }),
          },
          initial: "listo",
          states: {
            listo: {
              on: { PROCESAR: "procesando" },
            },
            procesando: {
              entry: assign({
                progreso: ({ context }) => ({
                  fase: "abriendo" as const,
                  hechas: 0,
                  total: context.archivo!.paginas,
                }),
                error: undefined,
                // El resultado anterior deja de valer aunque este proceso falle.
                resultado: undefined,
              }),
              invoke: {
                src: "procesar",
                input: ({ context }) => ({
                  bytes: context.archivo!.bytes,
                  config: context.config,
                  semilla: context.semilla,
                  recursos: recursosDe(context),
                }),
              },
              on: {
                PROGRESO: {
                  actions: assign({
                    progreso: ({ event }) => event.progreso,
                  }),
                },
                "PROCESO.LISTO": {
                  target: "terminado",
                  actions: assign({ resultado: ({ event }) => event.bytes }),
                },
                "PROCESO.FALLO": {
                  target: "errorProceso",
                  actions: assign({
                    error: ({ event }) => event.mensaje,
                    progreso: undefined,
                  }),
                },
                CANCELAR: { target: "listo", actions: "descartarResultado" },
                // La configuración queda fija mientras se procesa.
                "CONFIG.CAMBIAR": {},
                REGENERAR: {},
              },
            },
            terminado: {
              on: {
                PROCESAR: "procesando",
                "CONFIG.CAMBIAR": {
                  guard: "cambioValido",
                  target: "listo",
                  actions: ["aplicarCambio", "descartarResultado"],
                },
                REGENERAR: {
                  target: "listo",
                  actions: ["sortearSemilla", "descartarResultado"],
                },
              },
            },
            errorProceso: {
              on: {
                PROCESAR: "procesando",
                "CONFIG.CAMBIAR": {
                  guard: "cambioValido",
                  target: "listo",
                  actions: ["aplicarCambio", "descartarResultado"],
                },
                REGENERAR: {
                  target: "listo",
                  actions: ["sortearSemilla", "descartarResultado"],
                },
              },
            },
          },
        },
      },
    },
    vistaPrevia: {
      initial: "inactiva",
      on: {
        "VISTA.PEDIR": { guard: "hayArchivo", target: ".esperando" },
        "CONFIG.CAMBIAR": {
          guard: and([
            "hayArchivo",
            "cambioValido",
            not(stateIn({ archivo: { abierto: "procesando" } })),
          ]),
          target: ".esperando",
        },
        REGENERAR: {
          guard: and([
            "hayArchivo",
            not(stateIn({ archivo: { abierto: "procesando" } })),
          ]),
          target: ".esperando",
        },
        // Una letra nueva cambia la vista previa solo si se está usando.
        "PERFIL.CAMBIAR": {
          guard: and([
            "hayArchivo",
            "usaLetraPropia",
            not(stateIn({ archivo: { abierto: "procesando" } })),
          ]),
          target: ".esperando",
        },
        "PAGINA.IR": {
          guard: "paginaValida",
          target: ".esperando",
          actions: assign({ pagina: ({ event }) => event.indice }),
        },
      },
      states: {
        inactiva: {},
        esperando: { after: { espera: "pidiendo" } },
        pidiendo: {
          invoke: {
            src: "previsualizar",
            input: ({ context }) => ({
              visor: context.archivo!.visor,
              indice: context.pagina,
              config: context.config,
              semilla: context.semilla,
              recursos: recursosDe(context),
            }),
            onDone: {
              target: "lista",
              actions: assign({
                previa: ({ event }) => event.output,
                errorPrevia: undefined,
              }),
            },
            onError: {
              target: "error",
              actions: assign({
                errorPrevia: ({ event }) => mensaje(event.error),
              }),
            },
          },
        },
        lista: {},
        error: {},
      },
    },
  },
});
