// Emisión del numerador mecánico: una imagen por página (color plano de la tinta con la
// máscara de alfa como /SMask) pintada con Multiply, más el número como texto invisible
// para que el folio se pueda buscar y seleccionar.
import {
  StandardFonts,
  TextRenderingMode,
  beginText,
  concatTransformationMatrix,
  drawObject,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rotateAndSkewTextDegreesAndTranslate,
  setFontAndSize,
  setGraphicsState,
  setTextRenderingMode,
  showText,
  type PDFDocument,
} from "@cantoo/pdf-lib";
import type { FolioConfig } from "@/lib/folio/config";
import { colocarFolio } from "@/lib/folio/layout";
import { folioDePagina } from "@/lib/folio/numbering";
import { aUsuario, geometriaVisible } from "@/lib/folio/pageGeometry";
import {
  cajaSello,
  dibujarSello,
  golpeDePagina,
  maquinaDe,
  recorrerDocumento,
  textoSello,
  type EstadoPagina,
} from "@/lib/folio/styles/mecanico";
import { paginaCruda, type Estampador } from "./pagina";

export interface FormatoMascara {
  bits: 4 | 8;
  /** Predictor PNG "Up": cada fila se guarda como diferencia con la anterior. */
  predictor: boolean;
}

/** Decidido midiendo peso y calidad (ADR 0004). */
export const FORMATO_MASCARA: FormatoMascara = { bits: 4, predictor: false };

/** Empaqueta el alfa (0–255) con la profundidad pedida y, si se pide, el predictor PNG Up. */
export function codificarMascara(
  alfa: Uint8Array,
  w: number,
  h: number,
  { bits, predictor }: FormatoMascara,
): Uint8Array {
  const porFila = bits === 8 ? w : Math.ceil(w / 2);
  const filas = new Uint8Array(porFila * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = alfa[y * w + x];
      if (bits === 8) filas[y * porFila + x] = a;
      else {
        const n = Math.round(a / 17); // 0..15
        filas[y * porFila + (x >> 1)] |= x & 1 ? n : n << 4;
      }
    }
  }
  if (!predictor) return filas;
  const salida = new Uint8Array((porFila + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (porFila + 1);
    salida[o] = 2; // Up
    for (let i = 0; i < porFila; i++) {
      const arriba = y > 0 ? filas[(y - 1) * porFila + i] : 0;
      salida[o + 1 + i] = (filas[y * porFila + i] - arriba) & 255;
    }
  }
  return salida;
}

/** El estado del documento se recorre en orden; si se pide una página anterior, se reinicia. */
function cursorDocumento(semilla: number, config: FolioConfig) {
  let recorrido = recorrerDocumento(semilla, config.desgaste);
  let siguiente = 0;
  return (indice: number): EstadoPagina => {
    if (indice < siguiente) {
      recorrido = recorrerDocumento(semilla, config.desgaste);
      siguiente = 0;
    }
    let estado = recorrido.next().value as EstadoPagina;
    for (siguiente++; siguiente <= indice; siguiente++)
      estado = recorrido.next().value as EstadoPagina;
    return estado;
  };
}

export function crearEstampadorMecanico(
  doc: PDFDocument,
  config: FolioConfig,
  semilla: number,
  total: number,
  formato: FormatoMascara = FORMATO_MASCARA,
): Estampador {
  // Falla antes de empezar si algún folio no entra en las ruedas.
  textoSello(
    Math.max(
      folioDePagina(0, total, config.inicio, config.sentido),
      folioDePagina(total - 1, total, config.inicio, config.sentido),
    ),
  );
  const ctx = doc.context;
  const multiply = ctx.register(ctx.obj({ Type: "ExtGState", BM: "Multiply" }));
  const fuente = doc.embedStandardFont(StandardFonts.Helvetica);
  const maquina = maquinaDe(semilla, config.alturaDigitoMm, config.desgaste);
  const estadoDe = cursorDocumento(semilla, config);
  const caja = cajaSello(config.alturaDigitoMm);
  // Texto invisible que ocupa la caja de los dígitos (Helvetica: 0,556 em por dígito).
  const texto = { tamano: caja.ancho / (0.556 * 6) };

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

    const mascara = ctx.register(
      ctx.flateStream(codificarMascara(sello.alfa, sello.w, sello.h, formato), {
        Type: "XObject",
        Subtype: "Image",
        Width: sello.w,
        Height: sello.h,
        ColorSpace: "DeviceGray",
        BitsPerComponent: formato.bits,
        ...(formato.predictor
          ? {
              DecodeParms: {
                Predictor: 15,
                Colors: 1,
                BitsPerComponent: formato.bits,
                Columns: sello.w,
              },
            }
          : {}),
      }),
    );
    // Base del mismo tamaño que la máscara (color constante: Flate la deja en casi nada).
    const color = new Uint8Array(sello.w * sello.h * 3);
    for (let i = 0; i < color.length; i += 3) color.set(sello.color, i);
    const imagen = ctx.register(
      ctx.flateStream(color, {
        Type: "XObject",
        Subtype: "Image",
        Width: sello.w,
        Height: sello.h,
        ColorSpace: "DeviceRGB",
        BitsPerComponent: 8,
        SMask: mascara,
      }),
    );

    const nombreImagen = pagina.node.newXObject("Folio", imagen);
    const nombreEstado = pagina.node.newExtGState("FolioGS", multiply);
    const nombreFuente = pagina.node.newFontDictionary(
      "FolioTexto",
      fuente.ref,
    );

    // Mismo giro que el estilo digital: el de la página más el del folio.
    const grados = g.rotacion + colocacion.grados;
    const rad = (grados * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const centro = aUsuario(g, colocacion.u, colocacion.v);
    const { anchoImagen: wi, altoImagen: hi } = sello;
    // Línea base del texto: abajo a la izquierda de la caja de los dígitos.
    const base = {
      x: centro.x - (caja.ancho / 2) * cos + (caja.alto / 2) * sin,
      y: centro.y - (caja.ancho / 2) * sin - (caja.alto / 2) * cos,
    };
    pagina.pushOperators(
      pushGraphicsState(),
      setGraphicsState(nombreEstado),
      concatTransformationMatrix(
        wi * cos,
        wi * sin,
        -hi * sin,
        hi * cos,
        centro.x - (wi / 2) * cos + (hi / 2) * sin,
        centro.y - (wi / 2) * sin - (hi / 2) * cos,
      ),
      drawObject(nombreImagen),
      popGraphicsState(),
      beginText(),
      setFontAndSize(nombreFuente, texto.tamano),
      setTextRenderingMode(TextRenderingMode.Invisible),
      rotateAndSkewTextDegreesAndTranslate(grados, 0, 0, base.x, base.y),
      showText(fuente.encodeText(digitos)),
      endText(),
    );
    return { folio, textos: [digitos], colocacion };
  };
}
