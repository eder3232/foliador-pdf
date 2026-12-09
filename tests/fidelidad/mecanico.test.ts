// Fidelidad del numerador mecánico (spec 0002): estampa los fixtures con el código real y
// los relee con pdf.js (matriz de la imagen del sello y texto invisible con el número).
import fs from "node:fs";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  ESQUINAS,
  PT_POR_CM,
  type FolioConfig,
} from "@/lib/folio/config";
import { cajaSello } from "@/lib/folio/styles/mecanico";
import { crearEstampadorMecanico } from "@/lib/pdf/estampadorMecanico";
import {
  cargarPdf,
  estamparDocumento,
  estamparPaginaSuelta,
} from "@/lib/pdf/stamp";
import { leerPdf, type PaginaLeida } from "../ayuda/pdfjs";

const fixture = (nombre: string) =>
  new Uint8Array(fs.readFileSync(`tests/fixtures/${nombre}`));
const GEOMETRIA = fixture("geometria.pdf");

const MECANICO: FolioConfig = {
  ...CONFIG_POR_DEFECTO,
  estilo: "mecanico",
  variacionXCm: 0.3,
  variacionYCm: 0.2,
  variacionGrados: 2,
};
const SIN_VARIACION = { variacionXCm: 0, variacionYCm: 0, variacionGrados: 0 };

async function foliar(
  bytes: Uint8Array,
  cambios: Partial<FolioConfig>,
  semilla = 7,
) {
  return estamparDocumento(
    await cargarPdf(bytes),
    { ...MECANICO, ...cambios },
    semilla,
  );
}

/** Los textos del sello (seis dígitos); el resto es contenido del fixture. */
const sellos = (p: PaginaLeida) =>
  p.textos.filter((t) => /^\d{6}$/.test(t.texto));

/** Bytes de la máscara del sello de cada página, leídos con pdf-lib. */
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
    throw new Error("Página sin sello");
  });
}

describe("posición en páginas rotadas y recortadas", () => {
  const caja = cajaSello(MECANICO.alturaDigitoMm);
  for (const esquina of ESQUINAS) {
    it(`${esquina}: a 3 cm / 2 cm de los bordes de la página como se ve, y derecho`, async () => {
      const paginas = await leerPdf(
        await foliar(GEOMETRIA, { esquina, ...SIN_VARIACION }),
      );
      expect(paginas).toHaveLength(10);
      for (const [i, p] of paginas.entries()) {
        const ctx = `página ${i + 1} (${p.ancho.toFixed(0)}×${p.alto.toFixed(0)})`;
        expect(p.imagenes, ctx).toHaveLength(1);
        const [img] = p.imagenes;
        expect(Math.abs(img.grados), ctx).toBeLessThan(0.01);
        if (esquina.endsWith("Derecha"))
          expect(p.ancho - (img.u + caja.ancho / 2), ctx).toBeCloseTo(
            3 * PT_POR_CM,
            0,
          );
        else expect(img.u - caja.ancho / 2, ctx).toBeCloseTo(3 * PT_POR_CM, 0);
        if (esquina.startsWith("superior"))
          expect(img.v - caja.alto / 2, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
        else
          expect(p.alto - (img.v + caja.alto / 2), ctx).toBeCloseTo(
            2 * PT_POR_CM,
            0,
          );
        // El número, como texto invisible, cubre la caja de los dígitos.
        const [t] = sellos(p);
        expect(t.texto, ctx).toBe(String(i + 1).padStart(6, "0"));
        expect(Math.abs(t.grados), ctx).toBeLessThan(0.01);
        expect(t.u, ctx).toBeCloseTo(img.u - caja.ancho / 2, 0);
      }
    });
  }
});

it("numera con 6 ruedas en ambos sentidos", async () => {
  for (const sentido of ["ascendente", "descendente"] as const) {
    const paginas = await leerPdf(
      await foliar(GEOMETRIA, { sentido, inicio: 95 }),
    );
    const numeros = paginas.map((p) =>
      sellos(p)
        .map((t) => t.texto)
        .join(""),
    );
    const esperados = Array.from({ length: 10 }, (_, i) =>
      String(sentido === "ascendente" ? 95 + i : 104 - i).padStart(6, "0"),
    );
    expect(numeros).toEqual(esperados);
  }
});

it("la variación desplaza y gira el sello dentro de ± el máximo", async () => {
  const paginas = await leerPdf(
    await foliar(GEOMETRIA, { variacionGrados: 3 }),
  );
  const giros = paginas.map((p) => p.imagenes[0].grados);
  for (const g of giros) expect(Math.abs(g)).toBeLessThanOrEqual(3);
  expect(new Set(giros.map((g) => g.toFixed(3))).size).toBeGreaterThan(5);
});

it("misma semilla ⇒ mismo PDF; otra semilla ⇒ otros sellos", async () => {
  const a = await foliar(GEOMETRIA, {}, 1);
  const b = await foliar(GEOMETRIA, {}, 1);
  const c = await foliar(GEOMETRIA, {}, 2);
  expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  const [ma, mc] = [await mascaras(a), await mascaras(c)];
  expect(ma.filter((m, i) => m !== mc[i]).length).toBe(10);
});

it("la vista previa de cada página es la página de salida", async () => {
  const salida = await foliar(GEOMETRIA, {}, 3);
  const [leida, finales] = [await leerPdf(salida), await mascaras(salida)];
  const origen = await cargarPdf(GEOMETRIA);
  // En desorden: el estado de la tinta y la deriva no dependen de qué se vio antes.
  for (const i of [7, 0, 9, 4]) {
    const { bytes } = await estamparPaginaSuelta(origen, i, MECANICO, 3);
    const [previa] = await leerPdf(bytes);
    expect(previa.imagenes, `página ${i + 1}`).toEqual(leida[i].imagenes);
    expect(await mascaras(bytes), `página ${i + 1}`).toEqual([finales[i]]);
  }
});

it("500 páginas agregan menos de 2 MB", async () => {
  // Se estampan 50 páginas y se extrapola: el peso por sello no depende de la página.
  const bytes = fixture("largo-300.pdf");
  const base = (await (await cargarPdf(bytes)).save()).length;
  const doc = await cargarPdf(bytes);
  const estampar = crearEstampadorMecanico(
    doc,
    MECANICO,
    5,
    doc.getPageCount(),
  );
  doc
    .getPages()
    .slice(0, 50)
    .forEach((p, i) => estampar(p, i));
  const porPagina = ((await doc.save()).length - base) / 50;
  expect(porPagina * 500).toBeLessThan(2 * 1024 * 1024);
});

it("un folio mayor que 999 999 no se procesa y se explica por qué", async () => {
  const config = { ...MECANICO, inicio: 999_995 };
  await expect(
    estamparDocumento(await cargarPdf(GEOMETRIA), config, 1),
  ).rejects.toThrow(/6 ruedas.*máximo 999 999/);
  await expect(
    estamparPaginaSuelta(await cargarPdf(GEOMETRIA), 0, config, 1),
  ).rejects.toThrow(/6 ruedas/);
});
