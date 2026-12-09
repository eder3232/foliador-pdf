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

export interface PaginaLeida {
  ancho: number;
  alto: number;
  textos: TextoLeido[];
  /** Valores de opacidad de relleno (`ca`) que se fijan en la página, en orden. */
  opacidades: number[];
}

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
    ops.fnArray.forEach((fn, k) => {
      if (fn !== OPS.setGState) return;
      for (const [clave, valor] of ops.argsArray[k][0] as [string, unknown][]) {
        if (clave === "ca" && typeof valor === "number") opacidades.push(valor);
      }
    });
    paginas.push({ ancho: vp.width, alto: vp.height, textos, opacidades });
    p.cleanup();
  }
  await tarea.destroy();
  return paginas;
}
