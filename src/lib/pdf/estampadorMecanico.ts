import type { PDFDocument } from "@cantoo/pdf-lib";
import type { FolioConfig } from "@/lib/folio/config";
import { cursor } from "@/lib/folio/deriva";
import { colocarFolio } from "@/lib/folio/layout";
import { folioDePagina } from "@/lib/folio/numbering";
import { geometriaVisible } from "@/lib/folio/pageGeometry";
import {
  cajaSello,
  dibujarSello,
  golpeDePagina,
  maquinaDe,
  recorrerDocumento,
  textoSello,
} from "@/lib/folio/styles/mecanico";
import { paginaCruda, type Estampador } from "./pagina";
import { crearEmisorTinta, type FormatoMascara } from "./selloRaster";

export function crearEstampadorMecanico(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
  formato?: FormatoMascara,
): Estampador {
  // Falla antes de empezar si algún folio no entra en las ruedas.
  textoSello(
    Math.max(
      folioDePagina(0, total, config.inicio, config.sentido),
      folioDePagina(total - 1, total, config.inicio, config.sentido),
    ),
  );
  const emitir = crearEmisorTinta(doc, formato);
  const maquina = maquinaDe(semilla, config.alturaDigitoMm, config.desgaste);
  const estadoDe = cursor(() => recorrerDocumento(semilla, config.desgaste));
  const caja = cajaSello(config.alturaDigitoMm);

  return (pagina, indice) => {
    const g = geometriaVisible(paginaCruda(pagina));
    const folio = folioDePagina(indice, total, config.inicio, config.sentido);
    const digitos = textoSello(folio);
    const estado = estadoDe(indice);
    const colocacion = colocarFolio(g, caja, config, estado.variacion);
    const sello = dibujarSello(
      folio,
      estado,
      golpeDePagina(semilla, indice, config.desgaste),
      maquina,
      config.tinta,
      semilla,
      indice,
    );
    emitir(pagina, g, colocacion, sello, caja, digitos);
    return { folio, textos: [digitos], colocacion };
  };
}
