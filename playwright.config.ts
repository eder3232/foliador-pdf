import { defineConfig } from "@playwright/test";

// E2E: usa el Chrome instalado en el equipo (channel "chrome"), así no hay que descargar navegadores.
// `pnpm test:e2e` corre contra el servidor de desarrollo; `pnpm test:e2e:prod`, contra el build de
// producción (necesario para "sin conexión": el servidor de desarrollo no deja cachear nada).
export const PRODUCCION = process.env.npm_lifecycle_event === "test:e2e:prod";
const url = PRODUCCION ? "http://localhost:3100" : "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: url, channel: "chrome" },
  webServer: PRODUCCION
    ? {
        // El sitio estático servido como en Cloudflare (`wrangler.jsonc`, `_headers`).
        command: "pnpm build && pnpm dlx wrangler@4 dev --port 3100",
        url,
        // Siempre un build nuevo: reusar un servidor viejo probaría otro código.
        reuseExistingServer: false,
        timeout: 300_000,
      }
    : { command: "pnpm dev", url, reuseExistingServer: true },
});
