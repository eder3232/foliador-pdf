// ¿El PDF es un escaneo o nació digital? (spec 0004). Sobre un PDF nacido digital, un folio de
// sello o a mano se ve pegado encima: la app lo avisa.
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  type PDFDocument,
  type PDFPage,
} from "@cantoo/pdf-lib";
import { geometriaVisible } from "@/lib/folio/pageGeometry";
import { paginaCruda } from "./pagina";

/** Parte de la página que debe cubrir una imagen para que la página cuente como escaneada. */
const COBERTURA_MINIMA = 0.8;
/** Páginas que se miran: suficiente para decidir y barato en documentos largos. */
const PAGINAS_MUESTRA = 20;

type Matriz = [number, number, number, number, number, number];
const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0];

/** m · n: primero m, después n (orden de `cm` en PDF). */
function componer(m: Matriz, n: Matriz): Matriz {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

const latin1 = new TextDecoder("latin1");

function bytesDe(contenido: unknown, doc: PDFDocument): string {
  if (contenido instanceof PDFRawStream) {
    return latin1.decode(decodePDFRawStream(contenido).decode());
  }
  if (contenido instanceof PDFArray) {
    return contenido
      .asArray()
      .map((ref) => bytesDe(doc.context.lookup(ref), doc))
      .join("\n");
  }
  return "";
}

/**
 * Área (en unidades de usuario²) de la imagen más grande que dibuja este contenido.
 * Intérprete mínimo: solo q, Q, cm y Do; los formularios se recorren un nivel.
 */
function imagenMayor(
  doc: PDFDocument,
  contenido: string,
  recursos: PDFDict | undefined,
  base: Matriz,
  nivel: number,
): number {
  const xobjetos = recursos?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  let ctm = base;
  const pila: Matriz[] = [];
  let operandos: string[] = [];
  let mayor = 0;
  for (const token of contenido.split(/[\s[\]<>]+/)) {
    if (token === "") continue;
    if (/^[-+.\d]/.test(token) || token.startsWith("/")) {
      operandos.push(token);
      continue;
    }
    if (token === "q") pila.push(ctm);
    else if (token === "Q") ctm = pila.pop() ?? base;
    else if (token === "cm" && operandos.length >= 6) {
      const m = operandos.slice(-6).map(Number) as Matriz;
      if (m.every(Number.isFinite)) ctm = componer(m, ctm);
    } else if (token === "Do" && operandos.length > 0) {
      const nombre = operandos[operandos.length - 1];
      const objeto = xobjetos?.lookup(PDFName.of(nombre.slice(1)));
      if (objeto instanceof PDFRawStream) {
        const subtipo = objeto.dict.get(PDFName.of("Subtype"));
        if (subtipo === PDFName.of("Image")) {
          mayor = Math.max(mayor, Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]));
        } else if (subtipo === PDFName.of("Form") && nivel < 1) {
          const matriz = objeto.dict.lookupMaybe(
            PDFName.of("Matrix"),
            PDFArray,
          );
          const m = matriz?.asArray().map((n) => Number(n.toString())) as
            Matriz | undefined;
          const interior =
            m && m.length === 6 && m.every(Number.isFinite) ? m : IDENTIDAD;
          const propios =
            objeto.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ??
            recursos;
          mayor = Math.max(
            mayor,
            imagenMayor(
              doc,
              bytesDe(objeto, doc),
              propios,
              componer(interior, ctm),
              nivel + 1,
            ),
          );
        }
      }
    }
    operandos = [];
  }
  return mayor;
}

export function paginaEscaneada(doc: PDFDocument, pagina: PDFPage): boolean {
  try {
    const g = geometriaVisible(paginaCruda(pagina));
    const area = g.ancho * g.alto;
    const contenido = bytesDe(pagina.node.Contents(), doc);
    return (
      imagenMayor(doc, contenido, pagina.node.Resources(), IDENTIDAD, 0) >=
      COBERTURA_MINIMA * area
    );
  } catch {
    // Contenido que no se puede leer: no es motivo para avisar.
    return false;
  }
}

/** Escaneado si lo son al menos la mitad de las primeras páginas. */
export function pareceEscaneado(doc: PDFDocument): boolean {
  const paginas = doc.getPages().slice(0, PAGINAS_MUESTRA);
  if (paginas.length === 0) return false;
  const escaneadas = paginas.filter((p) => paginaEscaneada(doc, p)).length;
  return escaneadas * 2 >= paginas.length;
}
