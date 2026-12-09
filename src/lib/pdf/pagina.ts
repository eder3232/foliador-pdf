import type { PDFPage } from "@cantoo/pdf-lib";
import type { Colocacion } from "@/lib/folio/layout";
import type { PaginaCruda } from "@/lib/folio/pageGeometry";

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
