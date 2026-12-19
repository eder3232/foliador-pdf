# Estrategia de tests

## Principio

Pocos tests que protejan lo que importa, y un chequeo rápido que diga si algo importante empeoró. No medimos cobertura.

Inspirado en "Coding Isn't About Code Anymore" (Theo, t3.gg): borró ~la mitad de los tests unitarios de su proyecto sin ninguna regresión que esos tests hubieran atrapado. Los tests inútiles se multiplican y generan casos absurdos, sobre todo cuando los escribe un agente. Lo que sí funciona es un chequeo que mide **lo que nos importa** y avisa cuando empeora: una estaca que guía el crecimiento.

## Lo que nos importa

1. El folio correcto, en cada página, en el orden correcto.
2. El folio en el lugar elegido y dentro de la hoja, en cualquier tipo de PDF.
3. La vista previa igual al resultado.
4. Que no se rompa ni se congele con PDFs reales.

## Los tres niveles

### 1. Chequeo de fidelidad del folio (la estaca) — Vitest

`tests/fidelity/`. Recorre un conjunto de PDFs reales de prueba (`tests/fixtures/`) × configuraciones representativas:

- Folia cada PDF con `stamp()`.
- Lo vuelve a leer con pdf.js y extrae el texto con sus coordenadas.
- Verifica por página: el texto esperado, el folio dentro de la hoja visible, en la esquina elegida, y que su posición coincide (tolerancia ±1 pt) con la que calcula `layout()` para la vista previa.
- Imprime una tabla resumen (archivo × configuración → ✓/✗ y desviación máxima).

Fixtures mínimos: A4 vertical, A4 apaisado, página con `/Rotate 90`, CropBox desplazado, tamaños mezclados, PDF con restricciones de edición, escaneo (imagen sin texto).

### 2. Propiedades del núcleo — Vitest + fast-check

Solo donde un test de propiedades dice más que los ejemplos:

- `numeroALetras(n)`: nunca vacío; para todo `n` en el rango soportado; unos pocos valores conocidos como ancla (1, 21, 100, 101, 1000, 1 000 000).
- `numbering`: la secuencia tiene tantas entradas como páginas a foliar, es estrictamente creciente/decreciente según el sentido, y continua entre archivos.
- `layout`: para cualquier página y configuración válidas sin desplazamiento extremo, el rectángulo del folio queda dentro de la página visible.

### 3. E2E — Playwright

Uno o dos flujos completos: cargar un PDF de fixtures → configurar → procesar → descargar → abrir la descarga y verificar el folio de la primera y la última página. Más una comparación visual de la vista previa contra el PDF renderizado para un caso.

## Qué NO se testea

- Snapshots de componentes o de HTML.
- Que un botón llame a una función, que un store cambie un campo, getters/setters.
- `pdf-lib` y `pdf.js` con mocks: se usan de verdad o no se testea.
- Casos que TypeScript o la validación de zod ya impiden.

## Reglas para escribir un test

- Su nombre o un comentario de una línea dice qué requisito o bug protege.
- Si un bug real se escapa, primero se agrega el test que lo habría atrapado (en el nivel más alto que lo detecte de forma barata), luego se corrige.
- Si un test falla por un cambio legítimo de implementación sin que cambie el comportamiento, el test estaba mal: se reescribe o se borra.

## Velocidad

`pnpm check` (tipos + lint + niveles 1 y 2) debe tardar menos de ~30 s. El e2e va aparte: `pnpm test:e2e` contra el servidor de desarrollo, y `pnpm test:e2e:prod` contra el sitio estático servido como en Cloudflare (construye antes y lo sirve con `wrangler dev`; incluye la prueba sin conexión, que solo funciona con la caché HTTP de producción). Si algo se vuelve lento, se trata como un bug.
