import type { PDFDocument } from "@cantoo/pdf-lib";
import type { FolioConfig } from "@/lib/folio/config";
import { cursor, recorrerDeriva } from "@/lib/folio/deriva";
import { colocarFolio } from "@/lib/folio/layout";
import { folioDePagina } from "@/lib/folio/numbering";
import { geometriaVisible } from "@/lib/folio/pageGeometry";
import {
  dibujarManuscrito,
  dibujarManuscritoPropio,
  perfilUsable,
  personaDe,
  prepararBanco,
  recorrerElecciones,
  type ImagenManuscrita,
} from "@/lib/folio/styles/manuscrito";
import { paginaCruda, type Estampador, type Recursos } from "./pagina";
import { crearEmisorTinta, type FormatoMascara } from "./selloRaster";

export function crearEstampadorManuscrito(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
  recursos: Recursos = {},
  formato?: FormatoMascara,
): Estampador {
  const emitir = crearEmisorTinta(doc, formato);
  const derivaDe = cursor(() => recorrerDeriva(semilla));
  const folioDe = (indice: number) =>
    folioDePagina(indice, total, config.inicio, config.sentido);

  // Letra propia si se pidió y el perfil alcanza; si no, la procedural (la UI lo avisa).
  let dibujar: (indice: number) => ImagenManuscrita;
  const { perfil } = recursos;
  if (config.letra === "propia" && perfil && perfilUsable(perfil)) {
    const banco = prepararBanco(perfil);
    const eleccionDe = cursor(() =>
      recorrerElecciones(semilla, banco, (i) => String(folioDe(i))),
    );
    dibujar = (indice) =>
      dibujarManuscritoPropio(
        folioDe(indice),
        eleccionDe(indice),
        banco,
        config.cuidado,
        config.alturaManuscritoMm,
        config.tintaLapicero,
        semilla,
        indice,
        total,
      );
  } else {
    const persona = personaDe(config.persona, config.cuidado);
    dibujar = (indice) =>
      dibujarManuscrito(
        folioDe(indice),
        persona,
        config.alturaManuscritoMm,
        config.tintaLapicero,
        semilla,
        indice,
        total,
      );
  }

  return (pagina, indice) => {
    const g = geometriaVisible(paginaCruda(pagina));
    const folio = folioDe(indice);
    const imagen = dibujar(indice);
    // La caja es la de la tinta real: en las esquinas derechas el número queda alineado a la
    // derecha, como lo escribiría una persona.
    const colocacion = colocarFolio(g, imagen, config, derivaDe(indice));
    const texto = String(folio);
    emitir(pagina, g, colocacion, imagen, imagen, texto);
    return { folio, textos: [texto], colocacion };
  };
}
