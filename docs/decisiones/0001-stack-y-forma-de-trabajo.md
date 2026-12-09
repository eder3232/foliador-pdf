# 0001 — Stack y forma de trabajo

- Fecha: 2026-12-09
- Estado: aceptada (revisada el mismo día: Zustand → XState; pdf-lib → @cantoo/pdf-lib)

## Contexto

`foliador-vite` (Vite + React + XState + shadcn) funciona pero tiene problemas de fondo:

- **La vista previa no coincide con el PDF**: eje Y invertido entre CSS y PDF; zoom aplicado dos veces y un factor 1,33 px/pt sobrante; la vista previa dibuja una caja de color con texto blanco mientras el PDF dibuja solo texto; pivotes de rotación distintos; texto que se sale de la hoja en esquinas derechas (no se mide el ancho); páginas con `/Rotate` y CropBox desplazado no se tienen en cuenta.
- **Lógica**: números en letras como tabla fija 0–1300 (el PDF deja el folio vacío por encima, la vista previa cambia a dígitos desde 600); "transparencia" que en realidad es opacidad y cuyo valor 0 es imposible; aleatoriedad que da la mitad del rango indicado, sin semilla y ausente de la vista previa; un color hex incompleto rompe el proceso; modo mixto descrito como centrado pero alineado a la izquierda.
- **Estado**: tres máquinas XState anidadas; si el procesamiento falla, la máquina padre no se entera y queda en "procesando"; la barra de progreso nunca recibe progreso; actor global a nivel de módulo.
- **Mantenimiento**: ~50 dependencias para usar 9 componentes; worker de pdf.js desde un CDN; proceso en el hilo principal; build sin validación de tipos; sin tests.

## Decisión

| Área                   | Elección                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Framework              | Next.js 16.5 (App Router), app 100 % cliente; nada del PDF pasa por el servidor                                                            |
| UI                     | shadcn/ui + Tailwind CSS 4, solo componentes usados                                                                                        |
| Estado                 | **XState v5**, con las reglas de abajo. Plantillas en `localStorage` con un módulo propio (sin otra librería de estado)                    |
| Escritura de PDF       | **`@cantoo/pdf-lib`** (fork mantenido de pdf-lib; misma API; maneja PDFs cifrados). Evidencia: `laboratorio/06-integracion-pdf/INFORME.md` |
| Lectura / vista previa | **`pdfjs-dist` directo** (sin `react-pdf`), worker servido desde el propio proyecto. Ver ADR 0002                                          |
| Procesamiento          | Web Worker con progreso por página y cancelación                                                                                           |
| Validación             | zod para la configuración                                                                                                                  |
| Tests                  | Vitest + fast-check (núcleo y fidelidad), Playwright (e2e). Estrategia en `docs/TESTING.md`                                                |
| Calidad                | ESLint (config de Next) + Prettier; `tsc --noEmit` en `pnpm check`                                                                         |
| Gestor de paquetes     | pnpm                                                                                                                                       |

### Reglas para XState (para no repetir los errores de `foliador-vite`)

1. **Una máquina principal**, plana o con regiones paralelas. Nada de máquinas hijas creadas en tiempo de ejecución cuyo estado el padre tenga que consultar.
2. **Las tareas asíncronas se declaran dentro del estado** (`invoke` con `fromPromise` / `fromCallback`; el worker de procesamiento como `fromCallback` que reenvía progreso). Al salir del estado, la tarea se cancela sola.
3. **Los componentes leen con `useSelector`**, nunca con `getSnapshot()` dentro del render.
4. **La configuración se actualiza con un solo evento** que lleva un parcial validado con zod, no un `assign` por campo.
5. **La máquina solo coordina**: posición, numeración y estilos viven en el núcleo puro (`src/lib/folio`), fuera de la máquina.
6. **Test basado en modelo**: secuencias de eventos al azar (fast-check) contra la máquina real con workers simulados; ningún camino queda atascado en un estado de trabajo ni deja workers abiertos. Se prefirió a `xstate/graph` porque ejercita también los actores invocados (aborto, cancelación, limpieza), que es donde aparecieron los fallos.
7. **Los recursos externos (workers) los posee un actor invocado** y se liberan en su limpieza: XState 5 no ejecuta las acciones `exit` de la raíz al detener la máquina.
8. Sin actores globales a nivel de módulo: la máquina se crea dentro del árbol de React del cliente.

El diagrama de la máquina se diseña en la spec antes de programarla.

Forma de trabajo: spec → aprobación → implementación con tests justificados → `pnpm check` → commit a pedido. Reglas en `CLAUDE.md`.

## Consecuencias

- El núcleo (`src/lib/folio`) se puede probar sin navegador y lo comparten la vista previa y el estampado: los bugs de discrepancia desaparecen por construcción y el chequeo de fidelidad lo vigila.
- Menos dependencias y menos código que mantener que en la versión anterior.
- Cada dependencia nueva requiere justificación.

## Pendiente

- (Resuelto) ADR 0002: `pdfjs-dist` directo.
- (Resuelto) Setup: dependencias, Vitest, Playwright, Prettier, scripts `check`, `test:e2e` y `fixtures`.
