import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/",
    "out/**",
    "build/**",
    // Temporales de `wrangler dev` (ADR 0006)
    ".wrangler/",
    "next-env.d.ts",
    // Experimentos fuera de la app (ver docs/analisis/laboratorio-2026-12.md)
    "laboratorio/",
  ]),
]);

export default eslintConfig;
