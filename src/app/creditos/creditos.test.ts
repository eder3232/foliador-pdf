// Spec 0004: los créditos nombran cada dependencia de producción (si se agrega una, este test
// exige acreditarla) con la misma licencia que declara su paquete.
import fs from "node:fs";
import { expect, it } from "vitest";
import { CREDITOS } from "./creditos";

const leer = (ruta: string) =>
  JSON.parse(fs.readFileSync(ruta, "utf8")) as Record<string, unknown>;

it("cada dependencia de producción está acreditada con su licencia", () => {
  const dependencias = Object.keys(
    leer("package.json").dependencies as Record<string, string>,
  );
  for (const paquete of dependencias) {
    const credito = CREDITOS.find((c) => c.paquete === paquete);
    expect(credito, `falta acreditar ${paquete}`).toBeDefined();
    const licencia = leer(`node_modules/${paquete}/package.json`).license;
    expect(credito!.licencia, paquete).toBe(licencia);
  }
});
