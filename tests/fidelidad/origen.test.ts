// Spec 0004: avisar cuando el PDF no parece escaneado (un folio simulado se vería pegado).
import fs from "node:fs";
import { expect, it } from "vitest";
import { CONFIG_POR_DEFECTO } from "@/lib/folio/config";
import { paginaEscaneada, pareceEscaneado } from "@/lib/pdf/origen";
import { cargarPdf, estamparDocumento } from "@/lib/pdf/stamp";

const cargar = async (nombre: string) =>
  cargarPdf(new Uint8Array(fs.readFileSync(`tests/fixtures/${nombre}`)));

it("los escaneos (también con OCR o con la imagen dentro de un formulario) se reconocen", async () => {
  expect(pareceEscaneado(await cargar("escaneado.pdf"))).toBe(true);
  const ocr = await cargar("escaneado-ocr.pdf");
  // La tercera página tiene la imagen dentro de un XObject Form.
  expect(ocr.getPages().map((p) => paginaEscaneada(ocr, p))).toEqual([
    true,
    true,
    true,
  ]);
});

it("los PDF nacidos digitales (también cifrados) no cuentan como escaneados", async () => {
  for (const nombre of ["geometria.pdf", "largo-300.pdf", "cifrado.pdf"]) {
    expect(pareceEscaneado(await cargar(nombre)), nombre).toBe(false);
  }
});

it("una imagen pequeña (un folio de sello ya puesto) no vuelve escaneada la página", async () => {
  const foliado = await estamparDocumento(
    await cargar("geometria.pdf"),
    { ...CONFIG_POR_DEFECTO, estilo: "mecanico" },
    1,
  );
  expect(pareceEscaneado(await cargarPdf(foliado))).toBe(false);
});
