// Emisión de los estilos simulados (numerador, manuscrito): una imagen por página (color
// plano de la tinta con la máscara de alfa como /SMask) pintada con Multiply, más el número
// como texto invisible para que el folio se pueda buscar y seleccionar (ADR 0004).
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
  type PDFPage,
} from "@cantoo/pdf-lib";
import type { Colocacion, TamanoFolio } from "@/lib/folio/layout";
import { aUsuario, type GeometriaVisible } from "@/lib/folio/pageGeometry";

export interface FormatoMascara {
  bits: 4 | 8;
  /** Predictor PNG "Up": cada fila se guarda como diferencia con la anterior. */
  predictor: boolean;
}

/** Decidido midiendo peso y calidad (ADR 0004). */
export const FORMATO_MASCARA: FormatoMascara = { bits: 4, predictor: false };

/** Imagen de tinta lista para emitir; centrada en la caja del folio. */
export interface ImagenTinta {
  w: number;
  h: number;
  /** Tamaño de la imagen en puntos. */
  anchoImagen: number;
  altoImagen: number;
  /** Alfa por píxel (0–255), fila 0 arriba. */
  alfa: Uint8Array;
  /** Color plano de la tinta (0–255). */
  color: readonly [number, number, number];
}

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

export type EmisorTinta = (
  pagina: PDFPage,
  g: GeometriaVisible,
  colocacion: Colocacion,
  imagen: ImagenTinta,
  caja: TamanoFolio,
  texto: string,
) => void;

/** Prepara los recursos compartidos del documento (Multiply y la fuente del texto invisible). */
export function crearEmisorTinta(
  doc: PDFDocument,
  formato: FormatoMascara = FORMATO_MASCARA,
): EmisorTinta {
  const ctx = doc.context;
  const multiply = ctx.register(ctx.obj({ Type: "ExtGState", BM: "Multiply" }));
  const fuente = doc.embedStandardFont(StandardFonts.Helvetica);

  return (pagina, g, colocacion, imagen, caja, texto) => {
    const mascara = ctx.register(
      ctx.flateStream(
        codificarMascara(imagen.alfa, imagen.w, imagen.h, formato),
        {
          Type: "XObject",
          Subtype: "Image",
          Width: imagen.w,
          Height: imagen.h,
          ColorSpace: "DeviceGray",
          BitsPerComponent: formato.bits,
          ...(formato.predictor
            ? {
                DecodeParms: {
                  Predictor: 15,
                  Colors: 1,
                  BitsPerComponent: formato.bits,
                  Columns: imagen.w,
                },
              }
            : {}),
        },
      ),
    );
    // Base del mismo tamaño que la máscara (color constante: Flate la deja en casi nada).
    const color = new Uint8Array(imagen.w * imagen.h * 3);
    for (let i = 0; i < color.length; i += 3) color.set(imagen.color, i);
    const ref = ctx.register(
      ctx.flateStream(color, {
        Type: "XObject",
        Subtype: "Image",
        Width: imagen.w,
        Height: imagen.h,
        ColorSpace: "DeviceRGB",
        BitsPerComponent: 8,
        SMask: mascara,
      }),
    );

    const nombreImagen = pagina.node.newXObject("Folio", ref);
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
    const { anchoImagen: wi, altoImagen: hi } = imagen;
    // Texto invisible que ocupa el ancho de la caja (Helvetica: 0,556 em por dígito),
    // con la línea base abajo a la izquierda.
    const tamano = caja.ancho / (0.556 * texto.length);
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
      setFontAndSize(nombreFuente, tamano),
      setTextRenderingMode(TextRenderingMode.Invisible),
      rotateAndSkewTextDegreesAndTranslate(grados, 0, 0, base.x, base.y),
      showText(fuente.encodeText(texto)),
      endText(),
    );
  };
}
