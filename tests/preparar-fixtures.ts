// Genera los PDFs de prueba si faltan (no se versionan).
import { execFileSync } from "node:child_process";
import fs from "node:fs";

export default function prepararFixtures() {
  const faltan = [
    "geometria.pdf",
    "largo-300.pdf",
    "cifrado.pdf",
    "escaneado.pdf",
    "escaneado-ocr.pdf",
  ].some((f) => !fs.existsSync(`tests/fixtures/${f}`));
  if (faltan)
    execFileSync(process.execPath, ["scripts/generar-fixtures.mjs"], {
      stdio: "inherit",
    });
}
