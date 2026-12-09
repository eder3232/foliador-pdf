// Adaptador de @cantoo/pdf-lib: lo único del proyecto que escribe en el PDF.
import {
  PDFDocument,
  StandardFonts,
  degrees,
  drawText,
  rgb,
  type PDFFont,
  type PDFName,
} from "@cantoo/pdf-lib";
import type { FolioConfig, Fuente } from "@/lib/folio/config";
import { colocarFolio, variacionUniforme } from "@/lib/folio/layout";
import { folioDePagina } from "@/lib/folio/numbering";
import { aUsuario, geometriaVisible } from "@/lib/folio/pageGeometry";
import { aleatorioDePagina } from "@/lib/folio/random";
import { dibujoDigital, type MedidorTexto } from "@/lib/folio/styles/digital";
import {
  paginaCruda,
  type Estampador,
  type FolioEstampado,
  type Recursos,
} from "./pagina";
import { crearEstampadorManuscrito } from "./estampadorManuscrito";
import { crearEstampadorMecanico } from "./estampadorMecanico";

const FUENTE_ESTANDAR: Record<Fuente, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  helveticaNegrita: StandardFonts.HelveticaBold,
  courierNegrita: StandardFonts.CourierBold,
};

/** Carga un PDF, incluidos los protegidos con permisos (contraseña de apertura vacía). */
export function cargarPdf(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { password: "", updateMetadata: false });
}

export function medidorDeFuente(fuente: PDFFont, tamano: number): MedidorTexto {
  const ascendente = fuente.heightAtSize(tamano, { descender: false });
  return {
    // Sin kerning: pdf-lib lo suma al medir, pero `Tj` dibuja sin él. Medir carácter a
    // carácter da el ancho que realmente ocupa el texto en la página.
    ancho: (texto) =>
      [...texto].reduce((t, c) => t + fuente.widthOfTextAtSize(c, tamano), 0),
    ascendente,
    descendente: fuente.heightAtSize(tamano) - ascendente,
  };
}

function colorRgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Prepara los recursos compartidos de un documento y devuelve la función que estampa una
 * página. `indice` y `total` son los del documento original: la vista previa estampa una
 * copia de una sola página con su índice real.
 */
export function crearEstampador(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
  recursos: Recursos = {},
): Estampador {
  switch (config.estilo) {
    case "mecanico":
      return crearEstampadorMecanico(doc, config, semilla, total);
    case "manuscrito":
      return crearEstampadorManuscrito(doc, config, semilla, total, recursos);
    case "digital":
      return crearEstampadorDigital(doc, config, semilla, total);
  }
}

/** Estilo digital: una fuente y, si hace falta, un único estado gráfico de opacidad. */
function crearEstampadorDigital(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
): Estampador {
  const fuente = doc.embedStandardFont(FUENTE_ESTANDAR[config.fuente]);
  const medidor = medidorDeFuente(fuente, config.tamanoPt);
  const color = colorRgb(config.color);
  const opacidad = config.opacidad / 100;
  const estadoGrafico =
    opacidad < 1
      ? doc.context.register(
          doc.context.obj({ Type: "ExtGState", ca: opacidad, CA: opacidad }),
        )
      : undefined;

  return (pagina, indice) => {
    const g = geometriaVisible(paginaCruda(pagina));
    const folio = folioDePagina(indice, total, config.inicio, config.sentido);
    const dibujo = dibujoDigital(folio, config, medidor);
    const colocacion = colocarFolio(
      g,
      dibujo,
      config,
      variacionUniforme(aleatorioDePagina(semilla, indice)),
    );

    const claveFuente: PDFName = pagina.node.newFontDictionary(
      "Folio",
      fuente.ref,
    );
    const claveEstado: PDFName | undefined = estadoGrafico
      ? pagina.node.newExtGState("FolioGS", estadoGrafico)
      : undefined;
    const rad = (colocacion.grados * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    for (const linea of dibujo.lineas) {
      // Centro de la caja + giro del folio, en el espacio visible (v hacia abajo).
      const u = colocacion.u + linea.x * cos - linea.y * sin;
      const v = colocacion.v - (linea.x * sin + linea.y * cos);
      const { x, y } = aUsuario(g, u, v);
      pagina.pushOperators(
        ...drawText(fuente.encodeText(linea.texto), {
          color,
          font: claveFuente,
          size: config.tamanoPt,
          // El giro de la página se compensa para que el folio se lea derecho.
          rotate: degrees(g.rotacion + colocacion.grados),
          xSkew: degrees(0),
          ySkew: degrees(0),
          x,
          y,
          graphicsState: claveEstado,
        }),
      );
    }
    return { folio, textos: dibujo.lineas.map((l) => l.texto), colocacion };
  };
}

/** Documento de una sola página (la `indice` de `origen`) con el folio puesto: la vista previa. */
export async function estamparPaginaSuelta(
  origen: PDFDocument,
  indice: number,
  config: FolioConfig,
  semilla: number,
  recursos: Recursos = {},
): Promise<{ bytes: Uint8Array; estampado: FolioEstampado }> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const [copia] = await doc.copyPages(origen, [indice]);
  doc.addPage(copia);
  const estampado = crearEstampador(
    doc,
    config,
    semilla,
    origen.getPageCount(),
    recursos,
  )(copia, indice);
  return { bytes: await doc.save(), estampado };
}

/** Estampa todas las páginas de un documento recién cargado. `alAvanzar` recibe páginas hechas. */
export async function estamparDocumento(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  alAvanzar?: (hechas: number, total: number) => void | Promise<void>,
  recursos: Recursos = {},
): Promise<Uint8Array> {
  const paginas = doc.getPages();
  const estampar = crearEstampador(
    doc,
    config,
    semilla,
    paginas.length,
    recursos,
  );
  for (let i = 0; i < paginas.length; i++) {
    estampar(paginas[i], i);
    await alAvanzar?.(i + 1, paginas.length);
  }
  return doc.save();
}
