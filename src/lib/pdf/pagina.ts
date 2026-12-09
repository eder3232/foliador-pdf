import type { PDFPage } from "@cantoo/pdf-lib";
import type { Colocacion } from "@/lib/folio/layout";
import type { PaginaCruda } from "@/lib/folio/pageGeometry";
import type { PerfilLetra } from "@/lib/folio/styles/manuscrito";

export function paginaCruda(pagina: PDFPage): PaginaCruda {
  return {
    mediaBox: pagina.getMediaBox(),
    cropBox: pagina.getCropBox(),
    rotate: pagina.getRotation().angle,
  };
}

export interface FolioEstampado {
  folio: number;
  textos: string[];
  colocacion: Colocacion;
}

export type Estampador = (pagina: PDFPage, indice: number) => FolioEstampado;

/** Datos del usuario que no van en la configuración (por tamaño o por privacidad). */
export interface Recursos {
  /** Perfil de letra propia (spec 0005), si el usuario tiene uno. */
  perfil?: PerfilLetra;
}
