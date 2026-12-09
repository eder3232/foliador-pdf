# 0002 — Vista previa con `pdfjs-dist` directo (no `react-pdf`)

- Fecha: 2026-12-09
- Estado: aceptada

## Contexto

La vista previa debe ser idéntica al PDF resultante: dibujamos la página con pdf.js y encima, en un canvas propio, el folio con el mismo generador que usa el worker. Se compararon en la práctica `react-pdf` 11.1.0 y `pdfjs-dist` 6.5.438 (la misma versión que usa `react-pdf` internamente), dentro de este proyecto Next 16.5, con un visor equivalente en cada uno: navegación, zoom, superposición en la esquina superior derecha visible y una prueba de estrés (25 cambios rápidos de página y zoom). Código del experimento: `laboratorio/07-visor-pdf/`.

## Resultados

| Criterio                                                                | `pdfjs-dist` directo                             | `react-pdf`                                                                                                                                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primera página (build de producción, 4 mediciones)                      | **47–58 ms**                                     | 342–346 ms                                                                                                                                                                  |
| JS descargado por la ruta (sin comprimir, incluye el worker de 1,24 MB) | **2,16 MB**                                      | 2,35 MB                                                                                                                                                                     |
| Errores en la prueba de estrés (geometría y 300 páginas)                | 0                                                | 0                                                                                                                                                                           |
| Estado final coherente tras el estrés                                   | Sí                                               | Sí                                                                                                                                                                          |
| Comportamiento oculto                                                   | Ninguno                                          | **Con el modo Suspense (activo por defecto en v11) el documento se recargaba solo al cambiar de página y la vista volvía a la página 1.** Se corrige con `suspense={false}` |
| Tamaño del canvas                                                       | Exacto (446,46 px)                               | Redondeado a enteros (446 px): desfase de hasta 0,5 px con la superposición                                                                                                 |
| Páginas rotadas, CropBox, /Rotate heredado                              | Correcto (el viewport de pdf.js ya los resuelve) | Correcto (mismo motor)                                                                                                                                                      |
| Código del visor                                                        | 105 líneas                                       | 81 líneas                                                                                                                                                                   |
| Cancelación de renders y aborto en StrictMode                           | Hay que programarlos (≈ 20 líneas)               | Los resuelve la librería                                                                                                                                                    |

## Decisión

Usar **`pdfjs-dist` directo**, con el worker servido por el propio proyecto (`new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)`).

Razones: primera página ~6 veces más rápida, menos JavaScript, ningún comportamiento oculto que interfiera con la máquina de estados, tamaño de canvas exacto para que la superposición coincida al píxel, y control directo de la tarea de render (encaja como actor invocado en XState: al salir del estado se cancela). Lo que `react-pdf` ahorra (cancelación y aborto) son pocas líneas y quedan cubiertas por la máquina.

## Consecuencias

- El visor se implementa como componente cliente cargado sin SSR (`next/dynamic` con `ssr: false` desde un componente cliente).
- Cada render de página se cancela antes de iniciar otro; la cancelación (`RenderingCancelledException`) y el aborto de carga al desmontar no se registran como errores.
- `react-pdf` queda descartado; no se instala.
