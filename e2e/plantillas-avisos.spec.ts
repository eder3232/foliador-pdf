// Spec 0004: plantillas y última configuración, avisos de los estilos simulados, sin conexión.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { PRODUCCION } from "../playwright.config";
import { leerPdf } from "../tests/ayuda/pdfjs";

/** La última configuración recordada (o undefined). */
const ultima = (page: import("@playwright/test").Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("foliador.plantillas.v1") ?? "{}")
        .ultima as { inicio: number; estilo: string } | undefined,
  );

test("una plantilla y la última configuración sobreviven a recargar la página", async ({
  page,
}) => {
  await page.goto("/");
  const inicio = page.getByRole("spinbutton", { name: "Número inicial" });
  await inicio.fill("50");
  await page.getByRole("combobox", { name: "Tipo de folio" }).click();
  await page.getByRole("option", { name: "Manuscrito (lapicero)" }).click();
  await page
    .getByRole("textbox", { name: "Guardar la configuración actual como" })
    .fill("Expediente");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect
    .poll(() => ultima(page))
    .toMatchObject({ inicio: 50, estilo: "manuscrito" });

  // Al volver, arranca con lo último que se usó.
  await page.reload();
  await expect(inicio).toHaveValue("50");
  await expect(
    page.getByRole("combobox", { name: "Tipo de folio" }),
  ).toHaveText("Manuscrito (lapicero)");

  await page.getByRole("button", { name: "Valores de fábrica" }).click();
  await expect(inicio).toHaveValue("1");
  await expect(
    page.getByRole("combobox", { name: "Tipo de folio" }),
  ).toHaveText("Digital");

  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(inicio).toHaveValue("50");
  await expect(
    page.getByRole("combobox", { name: "Tipo de folio" }),
  ).toHaveText("Manuscrito (lapicero)");
});

test("avisa sobre PDF nacido digital solo con los estilos simulados", async ({
  page,
}) => {
  await page.goto("/");
  const aviso = page.getByTestId("aviso-digital");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByTestId("vista-previa")).toBeVisible();
  await expect(aviso).toBeHidden();

  await page.getByRole("combobox", { name: "Tipo de folio" }).click();
  await page.getByRole("option", { name: "Numerador mecánico" }).click();
  await expect(aviso).toBeVisible();
  await expect(page.getByText("no reemplaza el foliado físico")).toBeVisible();

  // Un escaneo no lleva el aviso.
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/escaneado.pdf");
  await expect(page.getByText("4 páginas")).toBeVisible();
  await expect(aviso).toBeHidden();
});

test("con la página ya cargada, folia y descarga sin conexión", async ({
  page,
  context,
}) => {
  // Cada proceso crea su worker; sin red, su script sale de la caché HTTP, que el servidor de
  // desarrollo no permite. Se prueba con `pnpm test:e2e:prod`.
  test.skip(
    !PRODUCCION,
    "Solo con el build de producción (pnpm test:e2e:prod)",
  );
  await page.goto("/");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByTestId("vista-previa")).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Foliar documento" }).click();
  const descarga = page.waitForEvent("download");
  await page.getByTestId("descargar").click();
  const paginas = await leerPdf(
    new Uint8Array(fs.readFileSync(await (await descarga).path())),
  );
  expect(paginas).toHaveLength(10);
  expect(
    paginas.every((p) => p.textos.some((t) => /^\d+$/.test(t.texto))),
  ).toBe(true);
});
