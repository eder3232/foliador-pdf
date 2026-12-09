// Fidelidad del manuscrito (spec 0003): estampa los fixtures con el código real y los relee
// con pdf.js. La caja de la tinta se mide con el texto invisible (ancho exacto de la tinta,
// línea base abajo) y el centro de la imagen, que está centrada en esa caja.
import fs from "node:fs";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  ESQUINAS,
  PT_POR_CM,
  type FolioConfig,
} from "@/lib/folio/config";
import { crearEstampadorManuscrito } from "@/lib/pdf/estampadorManuscrito";
import {
  cargarPdf,
  estamparDocumento,
  estamparPaginaSuelta,
} from "@/lib/pdf/stamp";
import { leerPdf, type PaginaLeida } from "../ayuda/pdfjs";

const fixture = (nombre: string) =>
  new Uint8Array(fs.readFileSync(`tests/fixtures/${nombre}`));
const GEOMETRIA = fixture("geometria.pdf");

const MANUSCRITO: FolioConfig = {
  ...CONFIG_POR_DEFECTO,
  estilo: "manuscrito",
  persona: 12345,
  variacionXCm: 0.4,
  variacionYCm: 0.3,
  variacionGrados: 3,
};
const SIN_VARIACION = { variacionXCm: 0, variacionYCm: 0, variacionGrados: 0 };

async function foliar(
  bytes: Uint8Array,
  cambios: Partial<FolioConfig>,
  semilla = 7,
) {
  return estamparDocumento(
    await cargarPdf(bytes),
    { ...MANUSCRITO, ...cambios },
    semilla,
  );
}

/** El folio (solo dígitos); el resto es contenido del fixture. */
const folio = (p: PaginaLeida) => p.textos.find((t) => /^\d+$/.test(t.texto));

/** Bytes de la máscara de tinta de cada página, leídos con pdf-lib. */
async function mascaras(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const xobjetos = p.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict);
    for (const [, ref] of xobjetos?.entries() ?? []) {
      const imagen = doc.context.lookup(ref);
      if (!(imagen instanceof PDFRawStream)) continue;
      const mascara = imagen.dict.lookup(PDFName.of("SMask"));
      if (mascara instanceof PDFRawStream)
        return Buffer.from(mascara.contents).toString("hex");
    }
    throw new Error("Página sin folio");
  });
}

describe("posición en páginas rotadas y recortadas", () => {
  for (const esquina of ESQUINAS) {
    it(`${esquina}: la tinta queda a 3 cm / 2 cm de los bordes de la página como se ve`, async () => {
      const paginas = await leerPdf(
        await foliar(GEOMETRIA, { esquina, ...SIN_VARIACION }),
      );
      for (const [i, p] of paginas.entries()) {
        const ctx = `página ${i + 1} (${p.ancho.toFixed(0)}×${p.alto.toFixed(0)})`;
        const t = folio(p);
        expect(t?.texto, ctx).toBe(String(i + 1));
        expect(p.imagenes, ctx).toHaveLength(1);
        const [img] = p.imagenes;
        expect(Math.abs(img.grados), ctx).toBeLessThan(0.01);
        const izquierda = t!.u;
        const derecha = t!.u + t!.ancho;
        const abajo = t!.v;
        const arriba = 2 * img.v - abajo;
        expect((izquierda + derecha) / 2, ctx).toBeCloseTo(img.u, 0);
        if (esquina.endsWith("Derecha"))
          expect(p.ancho - derecha, ctx).toBeCloseTo(3 * PT_POR_CM, 0);
        else expect(izquierda, ctx).toBeCloseTo(3 * PT_POR_CM, 0);
        if (esquina.startsWith("superior"))
          expect(arriba, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
        else expect(p.alto - abajo, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
      }
    });
  }
});

it("numera sin ceros a la izquierda, en ambos sentidos", async () => {
  for (const sentido of ["ascendente", "descendente"] as const) {
    const paginas = await leerPdf(
      await foliar(GEOMETRIA, { sentido, inicio: 95 }),
    );
    const esperados = Array.from({ length: 10 }, (_, i) =>
      String(sentido === "ascendente" ? 95 + i : 104 - i),
    );
    expect(paginas.map((p) => folio(p)?.texto)).toEqual(esperados);
  }
});

it("misma semilla y persona ⇒ mismo PDF; otra persona u otra semilla ⇒ otra tinta", async () => {
  const a = await foliar(GEOMETRIA, {}, 1);
  const b = await foliar(GEOMETRIA, {}, 1);
  expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  const ma = await mascaras(a);
  const otraPersona = await mascaras(
    await foliar(GEOMETRIA, { persona: 999 }, 1),
  );
  const otraSemilla = await mascaras(await foliar(GEOMETRIA, {}, 2));
  expect(ma.filter((m, i) => m !== otraPersona[i]).length).toBe(10);
  expect(ma.filter((m, i) => m !== otraSemilla[i]).length).toBe(10);
});

it("la vista previa de cada página es la página de salida", async () => {
  const salida = await foliar(GEOMETRIA, {}, 3);
  const [leida, finales] = [await leerPdf(salida), await mascaras(salida)];
  const origen = await cargarPdf(GEOMETRIA);
  for (const i of [6, 0, 9, 3]) {
    const { bytes } = await estamparPaginaSuelta(origen, i, MANUSCRITO, 3);
    const [previa] = await leerPdf(bytes);
    expect(previa.imagenes, `página ${i + 1}`).toEqual(leida[i].imagenes);
    expect(await mascaras(bytes), `página ${i + 1}`).toEqual([finales[i]]);
  }
});

it("500 páginas agregan menos de 2 MB", async () => {
  const bytes = fixture("largo-300.pdf");
  const base = (await (await cargarPdf(bytes)).save()).length;
  const doc = await cargarPdf(bytes);
  const estampar = crearEstampadorManuscrito(
    doc,
    MANUSCRITO,
    5,
    doc.getPageCount(),
  );
  // Páginas con folios de 3 cifras (los más anchos del fixture).
  doc
    .getPages()
    .slice(200, 250)
    .forEach((p, i) => estampar(p, 200 + i));
  const porPagina = ((await doc.save()).length - base) / 50;
  expect(porPagina * 500).toBeLessThan(2 * 1024 * 1024);
});
