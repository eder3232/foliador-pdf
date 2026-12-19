@AGENTS.md

# Foliador PDF — reglas del proyecto

App web que folia PDFs (pone un número de folio en cada página) **100 % en el navegador**.
Es la reescritura de `foliador-vite`; los bugs de esa versión están en `docs/decisiones/0001-stack-y-forma-de-trabajo.md`.

- Producto: `docs/PRODUCTO.md`
- Arquitectura y coordenadas: `docs/ARQUITECTURA.md`
- Tests: `docs/TESTING.md`
- Decisiones: `docs/decisiones/` · Specs: `docs/specs/`

## Idioma

- Conversación, documentación, specs, mensajes de commit y textos de la UI: **español**.
- Código (nombres de variables, funciones, tipos): inglés, salvo términos del dominio sin buen equivalente (`folio`, `numeroALetras`).

## Flujo de trabajo

1. **Spec** — Antes de una funcionalidad, Claude escribe `docs/specs/NNNN-nombre.md` con criterios de aceptación verificables.
2. **Aprobación** — El usuario aprueba o corrige la spec. Sin spec aprobada no se implementa (excepto arreglos pequeños y obvios).
3. **Implementación** — Junto con los tests que la spec justifique (ver reglas de tests).
4. **Verificación** — `pnpm check` en verde. Si toca la UI, abrir la app y comprobarlo de verdad; si no se pudo comprobar, decirlo.
5. **Commit** — Solo cuando el usuario lo pida.

"Terminado" = criterios de aceptación cumplidos + `pnpm check` en verde. Nunca "debería funcionar".

Toda decisión que cambie el stack, la arquitectura o estas reglas se registra como ADR en `docs/decisiones/`.

## Reglas de tests (resumen; detalle en `docs/TESTING.md`)

- Pocos tests que protejan lo que importa. **No** hay meta de cobertura.
- Cada test declara qué requisito o bug protege (en su nombre o en un comentario de una línea). Si no puede decirlo, no se escribe.
- Probar **resultados observables** (el PDF generado, el texto que se lee de vuelta, las coordenadas), no detalles de implementación.
- Prohibido: snapshots de componentes, mocks de `pdf-lib`/`pdf.js`, tests que solo repiten la implementación, tests de casos que el tipo de TypeScript ya impide.
- Preferir tests de propiedades (fast-check) a decenas de casos escritos a mano.
- Si el usuario pregunta "¿por qué agregaste este test?", responder con el requisito que protege; si no hay buena respuesta, borrarlo y ajustar esta sección para que no se repita.

## Reglas de código

- **El núcleo es puro**: `src/lib/folio/` no importa React, Next ni APIs del DOM. Recibe datos y devuelve datos. Ahí viven la numeración, el texto en letras y el cálculo de posición.
- **Una sola fuente de verdad para la posición**: la vista previa y el PDF usan la misma función de layout. Nunca duplicar el cálculo de coordenadas en un componente.
- Unidades internas en **puntos PDF** (1 cm = 72 / 2.54 pt). La conversión a píxeles ocurre solo en la vista previa.
- Los PDFs del usuario **nunca** salen del navegador: nada de route handlers, server actions ni servicios externos que reciban el archivo.
- El código que usa `pdf.js`, `pdf-lib`, `File` o `window` va en componentes `"use client"` o en el Web Worker.
- Sin `any`. TypeScript estricto. El build valida tipos.
- **Interfaz con `@eder3232/forge-ui`** (ADR 0005): componentes de `/core` y el Inspector de `/app`, sin shell. Versión fija: subirla es una decisión explícita que se prueba con las e2e. Textos con su escala (`text-body`, `text-caption`, `text-title`…) y colores con sus tokens (`text-muted-foreground`, `text-error-text`, `bg-primary-soft`…); los avisos con `Alert` (un error siempre lleva icono). La marca Hitagi solo en `/creditos`. Nunca `<input type="number">`: `SimpleNumberInput`. Lo que es solo del foliador (zona de carga, lienzo de la letra, vista previa) se queda aquí; a forge-ui va solo lo que sirve a más de un programa.
- **Dependencias nuevas**: proponerlas al usuario antes de instalarlas y justificar por qué no basta lo que ya hay.
- Next.js 16.5 tiene cambios respecto a lo que Claude conoce: leer la guía relevante en `node_modules/next/dist/docs/` antes de usar una API de Next.

## Comandos

- `pnpm dev` — servidor de desarrollo
- `pnpm dev:red` — servidor de desarrollo abierto a la red local (para capturar la letra en el celular)
- `pnpm check` — tipos + lint + tests unitarios/integración. Debe tardar poco (objetivo < 30 s); si se vuelve lento, es un problema a arreglar.
- `pnpm test` — solo tests (Vitest)
- `pnpm test:e2e` — Playwright contra el servidor de desarrollo (usa el Chrome instalado, `channel: "chrome"`)
- `pnpm test:e2e:prod` — los mismos e2e contra un build nuevo servido como en Cloudflare con `wrangler dev` (incluye "sin conexión", que el servidor de desarrollo no permite)
- `pnpm fixtures` — genera los PDFs de prueba en `tests/fixtures/` (no se versionan)
- `pnpm format` — Prettier
- `pnpm build` — sitio estático en `out/` (`output: "export"`, ADR 0006); Cloudflare lo publica en `foliador.eder3232.com`

## Jardinería

El código basura crece más rápido que la maleza. Cuando Claude o el usuario detecten algo que sobra (código muerto, dependencias sin uso, tests inútiles, docs desactualizados), se quita en cuanto se ve, y si la causa fue una regla floja, se corrige la regla aquí.
