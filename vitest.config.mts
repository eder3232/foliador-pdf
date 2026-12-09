import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests del núcleo y de fidelidad: corren en Node, sin DOM (ver docs/TESTING.md).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    globalSetup: ["./tests/preparar-fixtures.ts"],
  },
});
