// Mensajes entre la página y el Web Worker que maneja los PDF.
import type { FolioConfig } from "@/lib/folio/config";

/** Avance real del proceso. Guardar no informa avance (pdf-lib no lo permite). */
export interface Progreso {
  fase: "abriendo" | "foliando" | "guardando";
  hechas: number;
  total: number;
}

export type PedidoWorker =
  | { tipo: "cargar"; id: number; bytes: ArrayBuffer }
  | {
      tipo: "previsualizar";
      id: number;
      indice: number;
      config: FolioConfig;
      semilla: number;
    }
  | {
      tipo: "procesar";
      id: number;
      bytes: ArrayBuffer;
      config: FolioConfig;
      semilla: number;
    };

export type RespuestaWorker =
  | { tipo: "cargado"; id: number; paginas: number; escaneado: boolean }
  | { tipo: "previa"; id: number; bytes: Uint8Array }
  | { tipo: "progreso"; id: number; progreso: Progreso }
  | { tipo: "procesado"; id: number; bytes: Uint8Array }
  | { tipo: "error"; id: number; mensaje: string };
