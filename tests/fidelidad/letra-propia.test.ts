// Fidelidad del manuscrito con la letra del usuario (spec 0005): mismo contrato que el
// manuscrito procedural (posición, número invisible, determinismo, vista previa = salida,
// peso), con el perfil de prueba hecho de los esqueletos.
import fs from "node:fs";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "@cantoo/pdf-lib";
import { expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  PT_POR_CM,
  type FolioConfig,
} from "@/lib/folio/config";
import { crearEstampadorManuscrito } from "@/lib/pdf/estampadorManuscrito";
import type { Recursos } from "@/lib/pdf/pagina";
import {
  cargarPdf,
  estamparDocumento,
  estamparPaginaSuelta,
} from "@/lib/pdf/stamp";
import { perfilDePrueba } from "../ayuda/perfilDePrueba";
import { leerPdf, type PaginaLeida } from "../ayuda/pdfjs";

const fixture = (nombre: string) =>
  new Uint8Array(fs.readFileSync(`tests/fixtures/${nombre}`));
const GEOMETRIA = fixture("geometria.pdf");

const PROPIA: FolioConfig = {
  ...CONFIG_POR_DEFECTO,
  estilo: "manuscrito",
  letra: "propia",
  persona: 12345,
};
const CON_PERFIL: Recursos = { perfil: perfilDePrueba(4) };

async function foliar(
  cambios: Partial<FolioConfig>,
  recursos: Recursos = CON_PERFIL,
  semilla = 7,
) {
  return estamparDocumento(
    await cargarPdf(GEOMETRIA),
    { ...PROPIA, ...cambios },
    semilla,
    undefined,
    recursos,
  );
}

const folio = (p: PaginaLeida) => p.textos.find((t) => /^\d+$/.test(t.texto));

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

it("la tinta queda en la esquina de la página como se ve, con el número invisible", async () => {
  const paginas = await leerPdf(
    await foliar({
      inicio: 95,
      variacionXCm: 0,
      variacionYCm: 0,
      variacionGrados: 0,
    }),
  );
  for (const [i, p] of paginas.entries()) {
    const ctx = `página ${i + 1}`;
    const t = folio(p);
    expect(t?.texto, ctx).toBe(String(95 + i));
    expect(p.imagenes, ctx).toHaveLength(1);
    expect(p.ancho - (t!.u + t!.ancho), ctx).toBeCloseTo(3 * PT_POR_CM, 0);
    expect(2 * p.imagenes[0].v - t!.v, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
  }
});

it("usa el perfil: misma semilla ⇒ mismo PDF; distinto de la letra procedural", async () => {
  const a = await foliar({}, CON_PERFIL, 1);
  const b = await foliar({}, CON_PERFIL, 1);
  expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  const procedural = await mascaras(
    await foliar({ letra: "procedural" }, CON_PERFIL, 1),
  );
  const propia = await mascaras(a);
  expect(propia.filter((m, i) => m !== procedural[i]).length).toBe(10);
});

it("sin perfil (plantilla abierta en otro navegador) se usa la letra procedural", async () => {
  const sinPerfil = await foliar({}, {}, 1);
  const procedural = await foliar({ letra: "procedural" }, {}, 1);
  expect(Buffer.from(sinPerfil).equals(Buffer.from(procedural))).toBe(true);
});

it("la vista previa de cada página es la página de salida", async () => {
  const finales = await mascaras(await foliar({}, CON_PERFIL, 3));
  const origen = await cargarPdf(GEOMETRIA);
  for (const i of [6, 0, 9, 3]) {
    const { bytes } = await estamparPaginaSuelta(
      origen,
      i,
      PROPIA,
      3,
      CON_PERFIL,
    );
    expect(await mascaras(bytes), `página ${i + 1}`).toEqual([finales[i]]);
  }
});

it("500 páginas agregan menos de 2 MB", async () => {
  const bytes = fixture("largo-300.pdf");
  const base = (await (await cargarPdf(bytes)).save()).length;
  const doc = await cargarPdf(bytes);
  const estampar = crearEstampadorManuscrito(
    doc,
    PROPIA,
    5,
    doc.getPageCount(),
    CON_PERFIL,
  );
  doc
    .getPages()
    .slice(200, 250)
    .forEach((p, i) => estampar(p, 200 + i));
  const porPagina = ((await doc.save()).length - base) / 50;
  expect(porPagina * 500).toBeLessThan(2 * 1024 * 1024);
});
