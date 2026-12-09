// Flujo completo (spec 0001): cargar un PDF, foliar, descargar y releer lo descargado.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { leerPdf } from "../tests/ayuda/pdfjs";

test("cargar, foliar y descargar un PDF con folios en orden", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByText("10 páginas")).toBeVisible();
  await expect(page.getByTestId("vista-previa")).toBeVisible();

  await page.getByRole("button", { name: "Foliar documento" }).click();
  const descarga = page.waitForEvent("download");
  await page.getByTestId("descargar").click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe("geometria-foliado.pdf");

  const paginas = await leerPdf(
    new Uint8Array(fs.readFileSync(await archivo.path())),
  );
  const folios = paginas.map(
    (p) => p.textos.find((t) => /^\d+$/.test(t.texto))?.texto,
  );
  expect(folios).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
});

// Spec 0002: el numerador se elige en la interfaz y el PDF lleva un sello por página.
test("foliar con el numerador mecánico", async ({ page }) => {
  await page.goto("/");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByTestId("vista-previa")).toBeVisible();
  await page.getByRole("combobox", { name: "Tipo de folio" }).click();
  await page.getByRole("option", { name: "Numerador mecánico" }).click();
  await expect(page.getByRole("combobox", { name: "Tinta" })).toBeVisible();

  await page.getByRole("button", { name: "Foliar documento" }).click();
  const descarga = page.waitForEvent("download");
  await page.getByTestId("descargar").click();
  const paginas = await leerPdf(
    new Uint8Array(fs.readFileSync(await (await descarga).path())),
  );
  expect(paginas.map((p) => p.imagenes.length)).toEqual(Array(10).fill(1));
  const folios = paginas.map(
    (p) => p.textos.find((t) => /^\d{6}$/.test(t.texto))?.texto,
  );
  expect(folios).toEqual(
    Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(6, "0")),
  );
});

// Spec 0003: el manuscrito se elige en la interfaz; números sin ceros, una imagen por página.
test("foliar con letra manuscrita", async ({ page }) => {
  await page.goto("/");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByTestId("vista-previa")).toBeVisible();
  await page.getByRole("combobox", { name: "Tipo de folio" }).click();
  await page.getByRole("option", { name: "Manuscrito (lapicero)" }).click();
  await expect(
    page.getByRole("button", { name: "Otra persona" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Foliar documento" }).click();
  const descarga = page.waitForEvent("download");
  await page.getByTestId("descargar").click();
  const paginas = await leerPdf(
    new Uint8Array(fs.readFileSync(await (await descarga).path())),
  );
  expect(paginas.map((p) => p.imagenes.length)).toEqual(Array(10).fill(1));
  const folios = paginas.map(
    (p) => p.textos.find((t) => /^\d+$/.test(t.texto))?.texto,
  );
  expect(folios).toEqual(Array.from({ length: 10 }, (_, i) => String(i + 1)));
});
