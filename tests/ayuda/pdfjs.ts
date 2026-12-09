// Lectura independiente de PDFs con pdf.js (build legacy para Node): es el "juez" de los
// tests de fidelidad. No usa nada de src/lib/folio para medir.
import path from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

// pdf.js exige "/" final, también en Windows.
const FUENTES =
  path
    .join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts")
    .replaceAll("\\", "/") + "/";

export interface TextoLeido {
  texto: string;
  /** Inicio de la línea base en la página como se ve (origen arriba a la izquierda), en pt. */
  u: number;
  v: number;
  ancho: number;
  tamano: number;
  /** Giro del texto como se ve, en grados antihorarios (0 = derecho). */
  grados: number;
}

export interface ImagenLeida {
  /** Centro de la imagen en la página como se ve (origen arriba a la izquierda), en pt. */
  u: number;
  v: number;
  ancho: number;
  alto: number;
  /** Giro como se ve, en grados antihorarios (0 = derecha). */
  grados: number;
}

export interface PaginaLeida {
  ancho: number;
  alto: number;
  textos: TextoLeido[];
  /** Valores de opacidad de relleno (`ca`) que se fijan en la página, en orden. */
  opacidades: number[];
  /** Imágenes pintadas en la página, con su matriz de dibujo. */
  imagenes: ImagenLeida[];
}

type Matriz = [number, number, number, number, number, number];
const por = (m: Matriz, n: Matriz): Matriz => [
  n[0] * m[0] + n[1] * m[2],
  n[0] * m[1] + n[1] * m[3],
  n[2] * m[0] + n[3] * m[2],
  n[2] * m[1] + n[3] * m[3],
  n[4] * m[0] + n[5] * m[2] + m[4],
  n[4] * m[1] + n[5] * m[3] + m[5],
];

export async function leerPdf(bytes: Uint8Array): Promise<PaginaLeida[]> {
  const tarea = getDocument({
    data: bytes.slice(),
    standardFontDataUrl: FUENTES,
    verbosity: 0,
  });
  const doc = await tarea.promise;
  const paginas: PaginaLeida[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n);
    const vp = p.getViewport({ scale: 1 });
    const contenido = await p.getTextContent();
    const textos = contenido.items
      .filter((i): i is TextItem => "str" in i && i.str.trim() !== "")
      .map((i) => {
        const [a, b, , , e, f] = i.transform;
        const [u, v] = vp.convertToViewportPoint(e, f);
        const [u1, v1] = vp.convertToViewportPoint(e + a, f + b);
        return {
          texto: i.str,
          u,
          v,
          ancho: i.width,
          tamano: Math.hypot(a, b),
          grados: (Math.atan2(-(v1 - v), u1 - u) * 180) / Math.PI,
        };
      });
    const ops = await p.getOperatorList();
    const opacidades: number[] = [];
    const imagenes: ImagenLeida[] = [];
    // Matriz actual (CTM), siguiendo q / Q / cm hasta cada imagen.
    let ctm: Matriz = [1, 0, 0, 1, 0, 0];
    const pila: Matriz[] = [];
    const aVista = (m: Matriz, x: number, y: number) =>
      vp.convertToViewportPoint(
        m[0] * x + m[2] * y + m[4],
        m[1] * x + m[3] * y + m[5],
      );
    ops.fnArray.forEach((fn, k) => {
      const args = ops.argsArray[k];
      if (fn === OPS.save) pila.push(ctm);
      else if (fn === OPS.restore) ctm = pila.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = por(ctm, args as Matriz);
      else if (fn === OPS.paintImageXObject) {
        const [u, v] = aVista(ctm, 0.5, 0.5);
        const [u0, v0] = aVista(ctm, 0, 0);
        const [u1, v1] = aVista(ctm, 1, 0);
        const [u2, v2] = aVista(ctm, 0, 1);
        imagenes.push({
          u,
          v,
          ancho: Math.hypot(u1 - u0, v1 - v0),
          alto: Math.hypot(u2 - u0, v2 - v0),
          grados: (Math.atan2(-(v1 - v0), u1 - u0) * 180) / Math.PI,
        });
      } else if (fn === OPS.setGState) {
        for (const [clave, valor] of args[0] as [string, unknown][]) {
          if (clave === "ca" && typeof valor === "number")
            opacidades.push(valor);
        }
      }
    });
    paginas.push({
      ancho: vp.width,
      alto: vp.height,
      textos,
      opacidades,
      imagenes,
    });
    p.cleanup();
  }
  await tarea.destroy();
  return paginas;
}
