// Spec 0005: capturar la letra con lápiz, enviarla a la PC, importarla en otro navegador y
// foliar con ella.
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import {
  DIGITOS,
  MUESTRAS_POR_DIGITO,
} from "../src/lib/folio/styles/manuscrito/perfil";
import { muestraDePrueba } from "../tests/ayuda/perfilDePrueba";
import { leerPdf } from "../tests/ayuda/pdfjs";

/** Escribe una muestra con eventos de lápiz reales (CDP), con presión. */
async function escribir(page: Page, lienzo: string, digito: string, i: number) {
  // CDP dispara en coordenadas de la ventana: el lienzo tiene que estar a la vista.
  const objetivo = page.getByRole("img", { name: lienzo });
  await objetivo.scrollIntoViewIfNeeded();
  const caja = (await objetivo.boundingBox())!;
  const [G, yb, x0] = [
    caja.height * 0.42,
    caja.y + caja.height * 0.75,
    caja.x + caja.width * 0.14,
  ];
  const cdp = await page.context().newCDPSession(page);
  for (const trazo of muestraDePrueba(digito, i, 2)) {
    const pts = trazo.filter((_, k) => k % 3 === 0 || k === trazo.length - 1);
    for (const [k, q] of pts.entries()) {
      const type = k === 0 ? "mousePressed" : "mouseMoved";
      await cdp.send("Input.dispatchMouseEvent", {
        type,
        x: x0 + q.x * G,
        y: yb + q.y * G,
        button: "left",
        buttons: 1,
        clickCount: k === 0 ? 1 : 0,
        pointerType: "pen",
        force: q.p,
      });
    }
    const q = pts[pts.length - 1];
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: x0 + q.x * G,
      y: yb + q.y * G,
      button: "left",
      buttons: 0,
      clickCount: 1,
      pointerType: "pen",
    });
  }
  await cdp.detach();
}

test("capturar la letra, enviarla a la PC, importarla y foliar con ella", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  // En la PC se descarga: sin menú de compartir.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", { value: undefined }),
  );
  await page.goto("/letra");
  const estado = page.getByTestId("estado-letra");
  await expect(estado).toContainText("0 de 50");
  for (const d of DIGITOS) {
    for (let i = 0; i < MUESTRAS_POR_DIGITO; i++) {
      await escribir(page, `Muestra ${i + 1} del ${d}`, d, i);
    }
  }
  await expect(estado).toContainText("50 de 50");
  await expect(estado).toContainText("ya se puede usar");
  await expect(page.getByTestId("vista-previa-letra")).toBeVisible();

  // Cada punto guarda su tiempo y la presión del lápiz.
  const guardada = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("foliador.letraPropia.v1")!),
  );
  const [trazo] = guardada.muestras["4"][0].trazos as number[][];
  expect(guardada.muestras["4"][0].tipo).toBe("pen");
  const tiempos = trazo.filter((_, k) => k % 4 === 2);
  const presiones = trazo.filter((_, k) => k % 4 === 3);
  expect(tiempos.at(-1)!).toBeGreaterThan(tiempos[0]);
  expect(presiones.every((p) => p > 0)).toBe(true);

  // Deshacer un trazo y borrar una muestra.
  await page
    .getByRole("img", { name: "Muestra 1 del 4" })
    .click({ position: { x: 5, y: 5 } });
  await page.getByRole("button", { name: "Deshacer trazo" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("foliador.letraPropia.v1")!).muestras[
            "4"
          ][0].trazos.length,
      ),
    )
    .toBe(guardada.muestras["4"][0].trazos.length);
  await page.getByRole("button", { name: "Borrar muestra" }).click();
  await expect(estado).toContainText("49 de 50");
  await escribir(page, "Muestra 1 del 4", "4", 0);
  await expect(estado).toContainText("50 de 50");

  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Enviar a mi PC" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toBe("mi-letra.foliador.json");
  const archivo = await descarga.path();
  const texto = fs.readFileSync(archivo, "utf8");

  // Otra "PC": otro navegador sin la letra.
  const pc = await browser.newContext();
  const p2 = await pc.newPage();
  await p2.goto("/");
  await p2.getByRole("combobox", { name: "Tipo de folio" }).click();
  await p2.getByRole("option", { name: "Manuscrito (lapicero)" }).click();
  await p2.getByRole("combobox", { name: "Letra" }).click();
  await expect(p2.getByRole("option", { name: "Mi letra" })).toBeDisabled();
  await p2.keyboard.press("Escape");

  await p2.getByLabel("Archivo de mi letra").setInputFiles(archivo);
  await expect(p2.getByRole("combobox", { name: "Letra" })).toHaveText(
    "Mi letra",
  );
  // Exportar → importar da el mismo perfil.
  expect(
    await p2.evaluate(() => localStorage.getItem("foliador.letraPropia.v1")),
  ).toBe(texto);

  await p2
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(p2.getByTestId("vista-previa")).toBeVisible();
  await p2.getByRole("button", { name: "Foliar documento" }).click();
  const [pdf] = await Promise.all([
    p2.waitForEvent("download"),
    p2.getByRole("button", { name: "Descargar PDF foliado" }).click(),
  ]);
  const paginas = await leerPdf(
    new Uint8Array(fs.readFileSync(await pdf.path())),
  );
  expect(paginas).toHaveLength(10);
  for (const [i, p] of paginas.entries()) {
    expect(p.textos.some((t) => t.texto === String(i + 1))).toBe(true);
    expect(p.imagenes).toHaveLength(1);
  }
  await pc.close();
});

test("un archivo que no es una letra se rechaza sin tocar la guardada", async ({
  page,
}) => {
  await page.goto("/letra");
  await page.getByLabel("Archivo de mi letra").setInputFiles({
    name: "otra-cosa.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"formato":"otra-cosa/1"}'),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "perfil" }),
  ).toContainText("no es un perfil de letra");
  expect(
    await page.evaluate(() => localStorage.getItem("foliador.letraPropia.v1")),
  ).toBeNull();
});
