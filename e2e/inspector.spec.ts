// Spec 0006: el panel de configuración como Inspector — restablecer por fila y posición con
// deslizador y número exacto sincronizados con la vista previa.
import { expect, test, type Page } from "@playwright/test";

/** La imagen de la vista previa, para saber si cambió. */
const imagenPrevia = (page: Page) =>
  page
    .getByTestId("vista-previa")
    .evaluate((c: HTMLCanvasElement) => c.toDataURL());

test("restablecer una fila la devuelve al valor de fábrica", async ({
  page,
}) => {
  await page.goto("/");
  const esquina = page.getByRole("combobox", { name: "Esquina" });
  const restablecer = page.getByRole("button", {
    name: "Restablecer Esquina",
  });
  await expect(restablecer).toBeHidden();

  await esquina.click();
  await page.getByRole("option", { name: "Inferior izquierda" }).click();
  await expect(esquina).toHaveText("Inferior izquierda");
  await restablecer.click();
  await expect(esquina).toHaveText("Superior derecha");
  await expect(restablecer).toBeHidden();

  // Un estilo recién elegido trae su variación: la sección no queda modificada.
  await page.getByRole("combobox", { name: "Tipo de folio" }).click();
  await page.getByRole("option", { name: "Numerador mecánico" }).click();
  await expect(
    page.getByRole("button", { name: "Restablecer Variación entre hojas" }),
  ).toBeDisabled();
});

test("el deslizador y el número exacto de la posición van juntos y actualizan la vista previa", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByTestId("entrada-archivo")
    .setInputFiles("tests/fixtures/geometria.pdf");
  await expect(page.getByTestId("vista-previa")).toBeVisible();
  await expect(page.getByText("Actualizando…")).toBeHidden();

  const nombre = "Distancia al borde lateral";
  const deslizador = page.getByRole("slider", { name: nombre });
  const numero = page.getByRole("textbox", { name: nombre });
  await expect(numero).toHaveValue("3.0");

  // Escribir el número mueve el deslizador y la vista previa cambia sin salir del campo.
  let antes = await imagenPrevia(page);
  await numero.fill("5.5");
  await expect(deslizador).toHaveAttribute("aria-valuenow", "5.5");
  await expect.poll(() => imagenPrevia(page)).not.toBe(antes);
  await expect(numero).toBeFocused();

  // Mover el deslizador cambia el número y la vista previa.
  antes = await imagenPrevia(page);
  await deslizador.focus();
  await page.keyboard.press("ArrowRight");
  await expect(numero).toHaveValue("5.6");
  await expect.poll(() => imagenPrevia(page)).not.toBe(antes);
});
