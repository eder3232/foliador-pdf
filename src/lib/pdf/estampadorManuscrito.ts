import type { PDFDocument } from "@cantoo/pdf-lib";
import type { FolioConfig } from "@/lib/folio/config";
import { cursor, recorrerDeriva } from "@/lib/folio/deriva";
import { colocarFolio } from "@/lib/folio/layout";
import { folioDePagina } from "@/lib/folio/numbering";
import { geometriaVisible } from "@/lib/folio/pageGeometry";
import { dibujarManuscrito, personaDe } from "@/lib/folio/styles/manuscrito";
import { paginaCruda, type Estampador } from "./pagina";
import { crearEmisorTinta, type FormatoMascara } from "./selloRaster";

export function crearEstampadorManuscrito(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
  formato?: FormatoMascara,
): Estampador {
  const emitir = crearEmisorTinta(doc, formato);
  const persona = personaDe(config.persona, config.cuidado);
  const derivaDe = cursor(() => recorrerDeriva(semilla));

  return (pagina, indice) => {
    const g = geometriaVisible(paginaCruda(pagina));
    const folio = folioDePagina(indice, total, config.inicio, config.sentido);
    const imagen = dibujarManuscrito(
      folio,
      persona,
      config.alturaManuscritoMm,
      config.tintaLapicero,
      semilla,
      indice,
      total,
    );
    // La caja es la de la tinta real: en las esquinas derechas el número queda alineado a la
    // derecha, como lo escribiría una persona.
    const colocacion = colocarFolio(g, imagen, config, derivaDe(indice));
    const texto = String(folio);
    emitir(pagina, g, colocacion, imagen, imagen, texto);
    return { folio, textos: [texto], colocacion };
  };
}
