# 0006 — Despliegue estático en Cloudflare en vez de Vercel

- Fecha: 2026-12-19
- Estado: aceptada (2026-12-19)
- Reemplaza «Despliegue: Vercel» de `docs/PRODUCTO.md`.

## Contexto

La app se publicaba en Vercel (`foliador-pdf.vercel.app`) como una app de Next con servidor. El autor quiere tenerla en Cloudflare con su dominio, `foliador.eder3232.com`; la zona `eder3232.com` ya está en Cloudflare.

El foliador no necesita servidor: los PDF nunca salen del navegador, no hay route handlers, server actions, proxy, cookies ni `next/image`, y las tres páginas (`/`, `/creditos`, `/letra`) se prerenderizan enteras en el build.

Había dos caminos en Cloudflare:

| Opción                                                                              | Qué implica                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Exportación estática** (`output: "export"`) + Workers con solo archivos estáticos | Next deja HTML, CSS y JS en `out/`; Cloudflare los sirve sin ejecutar código. Exige quitar `cacheComponents` y `partialPrefetching`, que la exportación estática no admite (venían activados por `create-next-app`; no se usan: no hay `"use cache"`, `cacheLife` ni `connection()`). |
| Adaptador OpenNext (`@opennextjs/cloudflare`)                                       | El servidor de Next corre dentro de un Worker. Dependencia nueva, cada visita ejecuta código (más límites y cuotas que vigilar) y el adaptador no está verificado por el equipo de Next para la 16.5. Todo eso para servir páginas que ya son estáticas.                              |

Prueba hecha antes de decidir (rama `deploy/cloudflare`):

| Prueba                                                                                                            | Resultado                                                                                       |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `next build` con `output: "export"`                                                                               | Las 3 páginas y el 404 salen como `○ (Static)` en `out/`                                        |
| Las 10 e2e (`pnpm test:e2e:prod`) contra `out/` servido por `wrangler dev`, que usa el mismo motor que Cloudflare | **10 de 10 pasan**, incluida «folia y descarga sin conexión»                                    |
| Rutas y cabeceras en `wrangler dev`                                                                               | `/`, `/creditos`, `/letra` → 200; una ruta que no existe → 404; `/_next/static/*` → `immutable` |

## Decisión

| Área              | Elección                                                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build             | `output: "export"` en `next.config.ts`; sin `cacheComponents` ni `partialPrefetching`                                                                                                                                                                  |
| Servicio          | Cloudflare Workers con solo archivos estáticos (`wrangler.jsonc`: `assets.directory = ./out`, sin `main`). Ningún código corre del lado de Cloudflare, así que es imposible que un PDF llegue a un servidor                                            |
| Dominio           | `foliador.eder3232.com` como dominio propio del Worker (`routes` con `custom_domain` en `wrangler.jsonc`): Cloudflare crea el registro DNS y el certificado                                                                                            |
| Caché             | `public/_headers` marca `/_next/static/*` como `immutable`. Sin eso Cloudflare sirve todo con `max-age=0` y el criterio 9 de la spec 0004 (foliar sin conexión con la página ya cargada) falla: el script del worker no sale de la caché del navegador |
| e2e de producción | `pnpm test:e2e:prod` sirve `out/` con `wrangler dev` en vez de `next start` (que no funciona con exportación estática): prueba lo mismo que se publica                                                                                                 |

## Consecuencias

- Cualquier función de Next que necesite servidor (route handlers que leen la petición, server actions, proxy, cookies, `next/image` con el cargador por defecto, rutas dinámicas sin `generateStaticParams`) **rompe el build**. Es lo que se quiere: la regla «los PDF nunca salen del navegador» queda garantizada por la plataforma, no solo por la disciplina.
- Si algún día hiciera falta servidor, la salida es OpenNext; se registraría en otro ADR.
- `vercel.json` se borra. El proyecto de Vercel deja de ser la versión publicada.
