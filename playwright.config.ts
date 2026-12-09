import { defineConfig } from "@playwright/test";

// E2E: usa el Chrome instalado en el equipo (channel "chrome"), así no hay que descargar navegadores.
export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
  },
});
