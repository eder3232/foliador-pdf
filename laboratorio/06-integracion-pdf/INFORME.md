# Experimento 06: llevar el folio al PDF en JavaScript

Proyecto: Foliador PDF (Next.js 16, todo en el navegador). Fecha: 2026-12-09.
Pruebas hechas en Node 24.7 (Windows 11) y en Chrome 158 headless (pdf.js 6.5.438 + Web Worker real).
Validación visual con **dos renderizadores**: pdf.js (en Chrome headless) y **PDFium** (`pypdfium2`, que ya estaba instalado; es el motor del visor de PDF de Chrome).

## TL;DR

* **Librería:** usar `@cantoo/pdf-lib` 2.11.x (fork mantenido de pdf-lib y casi compatible con su API). `pdf-lib` 1.17.1 funciona para todo lo que medimos, pero no publica una versión desde 2021-11 y **no abre PDFs cifrados**. `@pdfme/pdf-lib` va en segundo lugar: tiene un bug con PNG (ver §Hallazgos) y necesita bundler.
* **Multiply y opacidad:** las tres librerías aceptan `blendMode` y `opacity` en `drawText`, `drawSvgPath`, `drawImage` y `drawRectangle`. El ExtGState sale con `/BM /Multiply` y los dos renderizadores lo pintan bien.
* **Sello raster:** incrustar los dígitos (y el marco) **una sola vez** y reutilizarlos agrega **0,5 KiB por página**. Un PNG único por página agrega **104 KiB por página** (+51 MiB en 500 páginas y 11 s). Si hace falta un sello único por página, conviene un **JPEG sin alfa sobre blanco con Multiply**: el resultado es igual y cuesta 20 KiB por página.
* **Manuscrito vectorial:** cabe sin problema **si no se usa la API ingenua**. Llamar a `drawSvgPath` por segmento crea un ExtGState por llamada: +2,7 MiB, y con `/Resources` compartido llega a **+519 MiB y unos 100 s**. Con content stream propio y ExtGState compartidos se agregan 2 KiB por página. Con Form XObjects por dígito, 0,2 KiB por página. **Ojo con lo visual:** teselar el trazo en tramos de opacidad distinta deja **costuras claras** en ambos renderizadores. Hay que dibujar **un contorno por trazo** y simular la presión con contornos superpuestos (no con tramos contiguos).
* **Web Worker:** el pipeline completo (texturas con OffscreenCanvas, pdf-lib, carga, estampado de 500 páginas y guardado) corre dentro de un module worker en **~1 s**. El hilo principal no se bloquea (hueco máximo de 17 ms).
* **/Rotate y CropBox:** `page.getSize()` **no sirve** para ubicar el folio. Hay que calcular en "coordenadas visuales" (CropBox ∩ MediaBox + /Rotate, que puede ser heredado). La función de `lib/visual.mjs` está validada en 11 casos en pdf.js y en PDFium.

## Tabla de resultados principal (500 páginas A4, pdf-lib 1.17.1 salvo que se indique)

"Agregado" es el tamaño de salida menos el del mismo PDF recargado y re-guardado sin folio (control `nada`). La entrada de texto pesa 0,74 MiB. La entrada "escaneada" pesa 139 MiB (un JPEG de 150 dpi en gris por página).

| Estrategia | Entrada | Agregado total | Agregado/pág | Tiempo total (carga+estampa+guardar) | RSS |
|---|---|---|---|---|---|
| Control: solo cargar y guardar | texto | 0 | 0 | 0,48 s | 103 MiB |
| Control: solo cargar y guardar | escaneado | 0 | 0 | 0,97 s | 352 MiB |
| **V-A** vector ingenuo (`drawSvgPath` por tramo) | texto | 2,74 MiB | 5,6 KiB | 2,4 s | 491 MiB |
| **V-B** vector optimizado (stream crudo + 16 ExtGState compartidos) | texto | 0,99 MiB | 2,0 KiB | 1,2 s | 163 MiB |
| **V-C** vector con Form XObject por dígito (10×4) | texto | 0,12 MiB | 0,2 KiB | 0,8 s | 135 MiB |
| V-A con `/Resources` compartido entre páginas | texto | **518,8 MiB** | 1 062 KiB | **95–104 s** | 1,7 GiB |
| V-B con `/Resources` compartido entre páginas | texto | 0,99 MiB | 2,0 KiB | 1,0 s | 90 MiB |
| **R-1** raster: 41 imágenes incrustadas una vez y reutilizadas | texto | 0,26 MiB | 0,5 KiB | 0,85 s | 210 MiB |
| **R-2** raster: PNG RGBA único de 600×250 por página | texto | 50,99 MiB | 104,4 KiB | 10,9 s | 228 MiB |
| **R-3** raster: JPEG único de 600×250 sobre blanco + Multiply | texto | 9,85 MiB | 20,2 KiB | 1,2 s | 151 MiB |
| R-1 / R-2 / R-3 | escaneado | 0,26 / 50,98 / 9,85 MiB | igual | 1,2 / 11,7 / 1,5 s | 385–471 MiB |
| V-A / V-B / V-C | escaneado | 2,72 / 0,98 / 0,12 MiB | igual | 2,6–3,2 / 1,5–1,9 / 1,2–1,5 s | 362–775 MiB |
| **Worker en Chrome**: R-1 + V-B juntos (pdf-lib) | texto | 1,2 MiB | 2,5 KiB | **1,03 s** (texturas 21 ms, estampa 478 ms, guardar 417 ms) | n/d |
| Worker en Chrome: idem con @cantoo/pdf-lib | texto | 2,1 MiB | 4,3 KiB | 0,87 s | n/d |

Los tiempos varían ±20 % entre corridas (se hicieron dos; la tabla completa de abajo es la segunda). Las tablas completas por librería están más abajo y en `salida/tabla_03_vector.md`, `salida/tabla_04_raster.md` y `salida/resultados.json`.

### Tabla completa: vector (03-vector-500.mjs)

| variante | entrada | libreria | pags | entrada (MiB) | salida (MiB) | agregado total | agregado/pag | carga ms | estampa ms | guardar ms | total ms | RSS MiB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nada | texto_500.pdf | pdf-lib | 500 | 0.74 | 0.74 | 0.00 MiB | 0.0 KiB | 137 | 0 | 400 | 537 | 104 |
| vector-ingenuo | texto_500.pdf | pdf-lib | 500 | 0.74 | 3.49 | 2.74 MiB | 5.6 KiB | 147 | 1211 | 1112 | 2470 | 492 |
| vector-optimizado | texto_500.pdf | pdf-lib | 500 | 0.74 | 1.73 | 0.99 MiB | 2.0 KiB | 137 | 440 | 621 | 1198 | 164 |
| vector-xobject | texto_500.pdf | pdf-lib | 500 | 0.74 | 0.86 | 0.12 MiB | 0.2 KiB | 121 | 115 | 601 | 837 | 132 |
| nada | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 139.18 | -0.00 MiB | 0.0 KiB | 207 | 0 | 776 | 983 | 352 |
| vector-ingenuo | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 141.90 | 2.72 MiB | 5.6 KiB | 209 | 1339 | 1632 | 3180 | 755 |
| vector-optimizado | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 140.16 | 0.98 MiB | 2.0 KiB | 232 | 752 | 922 | 1906 | 383 |
| vector-xobject | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 139.30 | 0.12 MiB | 0.2 KiB | 261 | 215 | 1017 | 1493 | 366 |
| vector-ingenuo | texto_500.pdf | @cantoo/pdf-lib | 500 | 0.74 | 7.88 | 6.56 MiB | 13.4 KiB | 206 | 1851 | 1442 | 3499 | 541 |
| vector-optimizado | texto_500.pdf | @cantoo/pdf-lib | 500 | 0.74 | 2.44 | 1.12 MiB | 2.3 KiB | 289 | 520 | 863 | 1672 | 156 |
| vector-ingenuo | texto_500.pdf | @pdfme/pdf-lib | 500 | 0.74 | 3.42 | 2.68 MiB | 5.5 KiB | 190 | 1888 | 1612 | 3690 | 445 |
| vector-optimizado | texto_500.pdf | @pdfme/pdf-lib | 500 | 0.74 | 1.72 | 0.99 MiB | 2.0 KiB | 184 | 499 | 557 | 1240 | 120 |
| vector-ingenuo | texto_500_rescomp.pdf | pdf-lib | 500 | 0.59 | 519.34 | 518.75 MiB | 1062.4 KiB | 103 | 9552 | 85122 | 94777 | 1673 |
| vector-optimizado | texto_500_rescomp.pdf | pdf-lib | 500 | 0.59 | 1.58 | 0.99 MiB | 2.0 KiB | 128 | 347 | 613 | 1088 | 90 |
| vector-optimizado | escaneado_500.pdf | pdf-lib | 3 | 139.18 | 0.84 | 0.01 MiB | 2.2 KiB | 183 | 6 | 2 | 191 | 225 |
| vector-ingenuo | texto_500.pdf | pdf-lib | 3 | 0.74 | 0.02 | 0.02 MiB | 5.8 KiB | 117 | 16 | 8 | 141 | 120 |

### Tabla completa: raster (04-raster-500.mjs)

| variante | entrada | libreria | pags | entrada (MiB) | salida (MiB) | agregado total | agregado/pag | carga ms | estampa ms | guardar ms | total ms | RSS MiB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| raster-reutilizado | texto_500.pdf | pdf-lib | 500 | 0.74 | 1.01 | 0.26 MiB | 0.5 KiB | 95 | 78 | 679 | 852 | 210 |
| raster-unico-png | texto_500.pdf | pdf-lib | 500 | 0.74 | 51.73 | 50.99 MiB | 104.4 KiB | 124 | 2227 | 8560 | 10911 | 228 |
| raster-unico-jpg | texto_500.pdf | pdf-lib | 500 | 0.74 | 10.59 | 9.85 MiB | 20.2 KiB | 121 | 189 | 851 | 1161 | 151 |
| raster-reutilizado | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 139.44 | 0.26 MiB | 0.5 KiB | 198 | 73 | 935 | 1206 | 385 |
| raster-unico-png | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 190.16 | 50.98 MiB | 104.4 KiB | 204 | 2254 | 9250 | 11708 | 471 |
| raster-unico-jpg | escaneado_500.pdf | pdf-lib | 500 | 139.18 | 149.03 | 9.85 MiB | 20.2 KiB | 193 | 179 | 1094 | 1466 | 402 |
| raster-reutilizado | texto_500.pdf | @cantoo/pdf-lib | 500 | 0.74 | 1.76 | 0.44 MiB | 0.9 KiB | 151 | 71 | 891 | 1113 | 148 |
| raster-unico-png | texto_500.pdf | @cantoo/pdf-lib | 500 | 0.74 | 52.80 | 51.48 MiB | 105.4 KiB | 148 | 2408 | 7202 | 9758 | 226 |
| raster-reutilizado texto_500.pdf @pdfme/pdf-lib | | | | | | ERROR: 
 node:internal/modules/run_main:107
     triggerUncaughtException(
     ^
 | | | | | | |
| raster-unico-png | texto_500.pdf | @pdfme/pdf-lib | 500 | 0.74 | 51.62 | 50.89 MiB | 104.2 KiB | 114 | 2268 | 6967 | 9349 | 226 |
| raster-reutilizado | escaneado_500.pdf | pdf-lib | 3 | 139.18 | 0.85 | 0.02 MiB | 6.4 KiB | 200 | 14 | 26 | 240 | 228 |
| raster-unico-png | escaneado_500.pdf | pdf-lib | 3 | 139.18 | 1.16 | 0.32 MiB | 108.9 KiB | 225 | 32 | 63 | 320 | 233 |
| raster-unico-jpg | escaneado_500.pdf | pdf-lib | 3 | 139.18 | 0.90 | 0.06 MiB | 21.0 KiB | 182 | 3 | 3 | 188 | 224 |

(`@pdfme/pdf-lib` en `raster-reutilizado` falla con "The input is not a PNG file!", ver §Hallazgos 3.)

---

## 1. Mantenimiento (00-mantenimiento.mjs)

| | pdf-lib | @cantoo/pdf-lib | @pdfme/pdf-lib |
|---|---|---|---|
| Versión | 1.17.1 | 2.11.1 | 6.2.8 |
| Última estable | **2021-11-06** | 2026-09-15 | 2026-10-21 (hay `-dev` del 2026-12-02) |
| Versiones estables en los últimos 12 meses | 0 | 21 | 29 (siguen la versión del monorepo pdfme, no necesariamente cambios en pdf-lib) |
| Licencia | MIT | MIT | MIT |
| GitHub: issues abiertos / último push / estrellas | 321 / 2024-07 / 8,7 k | 43 / 2026-11 / 373 | 64 (de todo el monorepo pdfme) / 2026-12 / 5,2 k |
| Módulos | CJS + ESM (`module`), sin `exports` | CJS + ESM con `exports` | **solo ESM** |
| Bundle ESM autocontenido para usar sin bundler | sí, `dist/pdf-lib.esm.min.js` (511 KiB, 201 KiB gz) | sí (600 KiB, 246 KiB gz) | **no** (importa 5 paquetes: requiere bundler, lo que en Next.js no es problema) |
| Dependencias | pako, upng, standard-fonts, tslib | fflate, culori, node-html-better-parser, tslib | pako, color, upng, standard-fonts, node-html-better-parser |
| Necesita DOM | no | no | no |
| Funciona en Web Worker | **sí** (probado) | **sí** (probado) | sin probar en worker por falta de bundle; su código no usa DOM |
| Extras relevantes | | **cifrado y descifrado** (`password`, `encrypt()`), **guardado incremental**, PDF/A, `drawSvg` | `password` (descifra) |

**Recomendación para el ADR:** `@cantoo/pdf-lib`. Tiene la misma API que pdf-lib (los scripts V-A, V-B, R-1 y R-2 corrieron sin cambios), mantenimiento activo, abre PDFs cifrados con contraseña de usuario vacía y **conserva el cifrado** al guardar (§Hallazgos 2), además de guardado incremental. Es la única opción probada que cubre los PDFs "protegidos" de entidades públicas, muy comunes en Perú. Riesgos: tiene una sola organización detrás (Cantoo), menos estrellas, y en un caso de nuestra prueba su salida pesó más que la de pdf-lib (§Hallazgos 5). Conviene fijar la versión exacta y envolver la librería en un adaptador propio, para poder volver a `pdf-lib` o pasar a `@pdfme/pdf-lib` cambiando solo un import.

## 2. Multiply y opacidad (02-blend-opacidad.mjs)

* En los tipos (`PDFPageOptions.d.ts`) de las tres librerías aparecen `opacity` y `blendMode?: BlendMode` en `drawText`, `drawImage`, `drawSvgPath`, `drawRectangle`, `drawLine`, `drawEllipse` y `drawCircle`. `BlendMode` incluye Normal, **Multiply**, Screen, Overlay, Darken, Lighten, ColorDodge, ColorBurn, HardLight, SoftLight, Difference y Exclusion. El código fuente (`maybeEmbedGraphicsState`) es idéntico en las tres: crea `{Type: ExtGState, ca, CA, BM}`.
* Validación del PDF guardado sin object streams: en las tres hay 336 ExtGState y 168 con `/BM /Multiply`, por ejemplo `/Type /ExtGState /ca 0.85 /BM /Multiply`.
* Visual (`salida/render_02_blend_pdf-lib_p1.png`, columna izquierda Normal y derecha Multiply): con Multiply el texto negro debajo del folio sigue negro y legible, y la tinta azul sobre el resaltado amarillo se oscurece a verde oliva, como pasa con tinta real. Con Normal y opacidad 0,85 la tinta "lava" el texto.
* **Trampa:** las tres librerías crean **un ExtGState nuevo por cada llamada** (no hay deduplicación) y le ponen un nombre aleatorio largo (`/GS-7098480789`). Con miles de llamadas por documento eso cuesta tamaño, memoria y tiempo. Ver V-A y §Hallazgos 1.

## 3. Vector manuscrito, 500 páginas (03-vector-500.mjs)

Folio de 3 dígitos. Cada dígito es un trazo de 30 a 60 puntos y cada tramo un cuadrilátero relleno con opacidad propia: unos 130 sub-paths por página y **66 224 en el documento**.

* **V-A ingenuo** (`drawSvgPath` por tramo): +5,6 KiB por página, 2,4 s y 491 MiB de RSS. Genera 66 k objetos ExtGState y un `q … cm … Q` por tramo.
* **V-B optimizado**: un content stream propio por página (`doc.context.flateStream` + `page.node.addContentStream`), opacidad cuantizada a 16 niveles y 16 ExtGState registrados **una vez** (`page.node.setExtGState(nombre, ref)`). Coordenadas con 1 decimal (0,035 mm). Resultado: +2,0 KiB por página y 1,2 s. Con 2 decimales serían 2,4 KiB.
* **V-C con XObject**: 40 Form XObjects (10 dígitos × 4 variantes de trazo) que cada página reutiliza con 3 `Do`. Agrega 0,2 KiB por página, pero las formas se repiten entre páginas.
* En el PDF escaneado el agregado es el mismo; el tiempo lo dominan la carga y el guardado de los 139 MiB de JPEG.
* **Conclusión de tamaño:** el vector sale barato si se escribe el content stream a mano. 500 folios suman 1 MiB (V-B), muy por debajo del raster único por página.
* **Conclusión visual (05):** ver §6. El teselado en tramos con opacidad distinta **se ve mal** (costuras y escalones), así que V-A y V-B sirven como medida de carga, **no como técnica final**. La técnica correcta, un contorno por trazo más un "núcleo de presión" superpuesto, tiene aún menos sub-paths (2–3 por trazo en lugar de 30–60), así que el tamaño debería quedar en ≤ 2 KiB por página.

## 4. Sello raster, 500 páginas (04-raster-500.mjs)

Activos generados con PIL (`gen_assets.py`): 40 PNG RGBA de dígitos de 50×70 px a 300 dpi (63 KiB en total), un marco con textura de 260×110 px (9 KiB) y 500 sellos únicos de 600×250 px (PNG: 49,6 MiB; JPEG q80 sobre blanco: 9,7 MiB).

* **R-1 reutilizado**: 41 imágenes incrustadas **una vez**; cada página hace 5 `drawImage` que apuntan al mismo XObject. Agrega **0,26 MiB en total** (0,5 KiB por página, casi todo en content streams y ExtGState) y tarda 0,85 s. **Es la estrategia del sello mecánico.**
* **R-2 PNG único por página**: +51 MiB y 10,9 s (8,5 s en `save`). pdf-lib **decodifica el PNG y lo vuelve a comprimir** como RGB Flate + SMask Flate, **sin predictores PNG**. Con texturas ruidosas el tamaño termina igual al del PNG original; con sellos de color plano puede quedar *más grande* que el PNG.
* **R-3 JPEG único + Multiply**: con Multiply el blanco es neutro (blanco × fondo = fondo), así que no se necesita canal alfa. Agrega 20 KiB por página y 1,2 s. Diferencia de render contra R-2 en el fondo del sello: media de 0,08 niveles y p99 de 2 niveles sobre 255, invisible (`salida/05_recortes_folio.png`).
* La variación por página en R-1 sale de combinar 4 variantes por dígito con un jitter de posición. Si se quiere más variación, se pueden agregar variantes (cada una cuesta unos 1,5 KiB una sola vez) o una "máscara de entintado" por página en JPEG de baja resolución.

## 5. PDFs de entrada realistas (01-generar-entradas.mjs)

* `texto_500.pdf`: 500 páginas A4 con 49 líneas de Helvetica, 0,74 MiB.
* `escaneado_500.pdf`: 500 páginas A4 con un JPEG en gris de 150 dpi y 1240×1754 px por página, cada uno incrustado por separado; 139 MiB.
* `texto_500_rescomp.pdf`: igual que el de texto, pero **todas las páginas comparten un mismo diccionario `/Resources`**. Este caso aparece en PDFs de algunos generadores y destapó el peor problema del experimento (§Hallazgos 1).
* El overhead del folio **no depende del contenido de la página**: en texto y en escaneado se agregan los mismos bytes. Lo que cambia es el tiempo y la memoria de cargar y guardar. pdf-lib **reescribe el PDF completo** al guardar: 0,5 s con 0,7 MiB y 1 s con 139 MiB, y el RSS pasa de unos 100 a unos 380 MiB.

## 6. Validación visual (05-validacion-visual.mjs, recortes.py)

**Qué funcionó para renderizar:** pdf.js no puede renderizar en Node sin un paquete de canvas nativo, que no instalamos. Se usó **Chrome headless** (`--headless=new`) abriendo `web/render.html`, servido por un servidor HTTP mínimo en Node (`lib/navegador.mjs`; el worker de pdf.js no funciona desde `file://`). La página renderiza con `pdfjs-dist/build/pdf.min.mjs` desde el `node_modules` local y sube cada PNG por POST. Como segundo renderizador se usó **PDFium vía `pypdfium2`**, que ya estaba instalado.

Archivos en `salida/`:
* `render_02_blend_*.png`: comparación Normal vs Multiply con las tres librerías.
* `05_costuras_comparacion.png`: 8 técnicas de trazo, pdf.js a la izquierda y PDFium a la derecha, a 3×.
  1. Tramos contiguos con opacidad propia: **costuras claras finas** en cada unión (artefacto de "conflation" del antialiasing, presente en ambos motores) y escalones de tono.
  2. Lo mismo dentro de un grupo de transparencia **knockout** (`/K true`): las costuras **no desaparecen** (el knockout solo evita la doble mezcla de solapes).
  3. Tramos contiguos con opacidad *constante*: también aparecen costuras, así que el problema es teselar, no variar la opacidad.
  4. **Un solo contorno por trazo**: limpio.
  5. Tramos que se solapan un 15 %: **rayas oscuras** de doble oscurecimiento en cada solape.
  6. y 7. Tramos opacos con el color aclarado según la densidad, más Multiply (con y sin knockout): siguen las costuras.
  8. **Contorno base (ca 0,6) más un segundo contorno "núcleo de presión" (ca 0,5)** cuyo ancho depende de la densidad: densidad variable, suave y **sin costuras** en ambos motores. **Esta es la técnica recomendada para el manuscrito.**
* `05_recortes_folio.png`: esquina del folio a 4× en páginas escaneadas (R-1, R-2, R-3, V-A y V-B). El texto del escaneo se lee a través del sello (Multiply) y R-2 y R-3 se ven iguales.
* `render_07_worker_p1.png`: salida generada íntegramente en el Web Worker.
* `06_rotaciones_montaje.png`: los 11 casos de rotación y CropBox.

## 7. Navegador y Web Worker (07-web-worker.mjs, web/worker-folio.mjs)

Prueba real en Chrome 158 headless: un **module worker** que importa el bundle ESM de pdf-lib (y de @cantoo/pdf-lib) desde `node_modules` e importa `lib/trazo.mjs`, que es puro y sin `node:*`. El worker:
1. genera el marco y 20 dígitos con textura usando **OffscreenCanvas** (`getImageData`/`putImageData` y `convertToBlob({type:'image/png'})`), en 17–21 ms;
2. hace `fetch` del PDF de 500 páginas y lo carga;
3. estampa el sello raster reutilizado y el folio vectorial optimizado en cada página;
4. guarda y devuelve el `ArrayBuffer` **transferido** (sin copia).

Dentro del worker: `typeof document === 'undefined'`, `typeof window === 'undefined'`, `OffscreenCanvas` y `CompressionStream` disponibles. Tiempos con pdf-lib: importar 25 ms, texturas 21 ms, carga 67 ms, estampa 478 ms y guardado 417 ms, **1,03 s en total**. Con @cantoo/pdf-lib: 0,87 s. Mientras tanto, el hilo principal siguió atendiendo un `setInterval` de 16 ms con un **hueco máximo de 17 ms**, o sea sin bloqueo. **Conclusión: todo el pipeline cabe en un Worker sin DOM.** Con Next.js basta `new Worker(new URL('./folio.worker.ts', import.meta.url), { type: 'module' })`.

## 8. /Rotate y CropBox (06-rotacion-cropbox.mjs, lib/visual.mjs, verificar_rotacion.py)

pdf-lib dibuja **siempre en el espacio de usuario sin girar**, y además:
* `page.getSize()`, `getWidth()` y `getHeight()` devuelven el **MediaBox**: ignoran el CropBox y el giro.
* `page.getRotation().angle` sí resuelve un `/Rotate` **heredado** del nodo `/Pages`. Puede ser negativo (-90), así que hay que normalizarlo: `((r % 360) + 360) % 360`.
* `getCropBox()` no hace la intersección con el MediaBox, aunque los visores sí la hacen.
* El parámetro `rotate` de `drawText`, `drawImage` y `drawRectangle` gira en sentido **antihorario** alrededor de (x, y). `/Rotate` gira la visualización en sentido **horario**.

Receta validada (`lib/visual.mjs`). Sea `[x0,y0,x1,y1]` = CropBox ∩ MediaBox y `r` el `/Rotate` normalizado. El tamaño visible es W×H, con W y H intercambiados si r es 90 o 270. Un punto visual `(u, v)`, medido desde la esquina superior izquierda de la página *tal como se ve*, va a:

| r | x | y | `rotate` para que el folio se lea derecho |
|---|---|---|---|
| 0 | x0 + u | y1 − v | 0° |
| 90 | x0 + v | y0 + u | 90° |
| 180 | x1 − u | y0 + v | 180° |
| 270 | x1 − v | y1 − u | 270° |

Para "arriba a la derecha": `origen = aUsuario(W − margen − anchoFolio, margen + altoFolio)` y se dibuja con `rotate: degrees(r)`. En content streams crudos se usa `cm` con `[cos r, sin r, −sin r, cos r, x, y]`.

Verificación por píxeles en pdf.js **y** en PDFium, sobre 11 casos: rot 0, 90, 180 y 270; CropBox desplazado; rot 90 con CropBox; `/Rotate` 270 heredado de `/Pages`; MediaBox con origen negativo; content stream original que deja la CTM escalada ×2 sin `Q`; `/Rotate -90`; CropBox más grande que el MediaBox. **11/11 OK en ambos motores.** El método ingenuo (rojo) termina abajo a la derecha (90), abajo a la izquierda e invertido (180), arriba a la izquierda y vertical (270), o fuera del área visible (CropBox desplazado, origen negativo). Ver `salida/06_rotaciones_montaje.png`.

La CTM sucia no afecta: al modificar una página, pdf-lib envuelve el contenido original en `q … Q` (`autoNormalizeCTM`). Lo confirmamos en el código (`PDFPageLeaf.normalize`) y en el caso 9.

---

## Recomendación

**Librería:** `@cantoo/pdf-lib` (versión fija) detrás de un adaptador propio. `pdf-lib` 1.17.1 queda como alternativa si no hay que soportar PDFs cifrados. Para validar y previsualizar, `pdfjs-dist`.

**Estrategia por estilo:**

| Estilo | Estrategia | Costo medido (500 pág.) |
|---|---|---|
| Sello numerador mecánico (textura) | **Raster R-1**: dígitos y marco PNG RGBA a 300 dpi, generados una vez por documento (OffscreenCanvas en el worker), incrustados **una vez** y reutilizados en cada página con `blendMode: Multiply` y opacidad de 0,9–0,95. Variación: 3–4 variantes por dígito + jitter. | +0,26 MiB, <1 s |
| Sello único por página (solo si de verdad hace falta) | **R-3**: JPEG sin alfa sobre blanco + Multiply (nunca PNG RGBA por página) | +20 KiB/pág, 1,2 s |
| Manuscrito con lapicero | **Vector**, content stream propio por página con ExtGState compartidos (`/BM /Multiply`, pocos niveles de `ca`). **Un contorno relleno por trazo** + 1–2 contornos de "núcleo de presión" superpuestos para la densidad. **No teselar** en tramos contiguos. Si se aceptan formas repetidas: Form XObject por glifo (V-C). | ≤ 2 KiB/pág (V-B), 0,2 KiB/pág (V-C) |

Siempre: ubicar con la receta de §8, generar en un Web Worker y devolver el `Uint8Array` transferido.

## Riesgos

1. **API de alto nivel con miles de llamadas:** cada `drawX({opacity|blendMode})` crea un ExtGState y cada `drawImage` una entrada nueva en `/XObject`. Hay que dibujar con content streams propios y recursos compartidos (helpers de unas 30 líneas, ver `lib/estampar.mjs`).
2. **`/Resources` compartido entre páginas:** pdf-lib (y los forks) *copian por valor* el diccionario heredado o compartido en cada página al normalizarla (en el código hay un `TODO: Clone Resources if inherited`). Con la API ingenua el diccionario compartido acumula 66 k entradas que se serializan en cada una de las 500 páginas: **519 MiB y 95–104 s**. Con V-B (nombres fijos, pocas entradas) no pasa nada.
3. **PDFs cifrados:** `pdf-lib` los rechaza, y con `ignoreEncryption: true` **genera un PDF corrupto** que ni pdf.js (PasswordException) ni PDFium (Data format error) abren. Es un riesgo alto en Perú (documentos "protegidos" de entidades). @cantoo y @pdfme los abren con `password: ''`.
4. **Memoria:** pdf-lib carga todo el PDF en memoria y lo reescribe entero. Con 139 MiB de entrada el RSS en Node llegó a 380–470 MiB (y 775 MiB con V-A). Con PDFs escaneados de 500 MB o más, un celular puede quedarse sin memoria. Mitigación: advertir según el tamaño, procesar en el worker y liberar referencias. El guardado incremental de @cantoo no ayudó en tiempo (§Hallazgos 4).
5. **Costuras del manuscrito** si el otro experimento entrega trazos como polígonos teselados. Hay que pedirle contornos por trazo.
6. **PNG en pdf-lib** se recomprime sin predictores. No conviene suponer que el tamaño en el PDF es el del PNG.
7. `removePage()` no elimina los objetos huérfanos: el PDF sigue pesando lo mismo. Para extraer páginas hay que usar `copyPages` a un documento nuevo. Importa si la app ofrece "foliar solo un rango".
8. Firmas digitales: cualquier reescritura invalida una firma existente. El guardado incremental de @cantoo deja intacto el prefijo original (comprobado byte a byte); con él la firma queda "modificada después de firmar" pero verificable. Esto se debería decidir en el ADR.

## Hallazgos adicionales

1. **El peor caso visto: `/Resources` compartido + API ingenua = 519 MiB.** Se reproduce con `node bench.mjs vector-ingenuo texto_500_rescomp.pdf`.
2. **Cifrado (08-incremental-cifrado.mjs):** sobre un PDF AES-256 con contraseña de propietario y usuario vacía:
   * `pdf-lib`: lanza `EncryptedPDFError`; con `ignoreEncryption` la salida queda corrupta.
   * `@cantoo/pdf-lib` con `password: ''`: carga, estampa y **guarda todavía cifrado**, y se ve bien en pdf.js y PDFium.
   * `@pdfme/pdf-lib` con `password: ''`: carga, estampa y guarda **descifrado** (le quita la protección).
3. **Bug en `@pdfme/pdf-lib` 6.2.8:** `embedPng(u8)` falla con "The input is not a PNG file!" si el `Uint8Array` es una vista con `byteOffset ≠ 0`, porque pasa `.buffer` a UPNG. Ocurre con Buffers chicos de Node (pool) y con `subarray()`. pdf-lib y @cantoo no tienen ese problema. Solución: pasar `u8.slice()`.
4. **Guardado incremental de @cantoo** sobre el escaneado de 139 MiB: el original queda intacto byte a byte y se agregan 1,7 MiB. Pero tardó **más**: estampa 8,9 s y guardado 4,2 s, contra 0,3 s y 1,5 s reescribiendo (el seguimiento de cambios es caro). Solo conviene usarlo por las firmas, no por velocidad.
5. **@cantoo/pdf-lib produce salidas más grandes con la API ingenua** (V-A: 6,6 MiB contra 2,7 MiB). Con documentos cargados deja los diccionarios de página fuera de los object streams y serializa los ExtGState inline. Con V-B la diferencia es menor (1,12 contra 0,99 MiB) y con R-1 es de 0,44 contra 0,26 MiB.
6. pdf-lib escribe las opacidades con la precisión completa del float (`/ca 0.5883784861164167`). Cuantizar ahorra bytes y permite reutilizar ExtGState.
7. pdf.js deja franjas de color en el antialias del texto negro: para verificar por píxeles hay que usar umbrales robustos (percentiles).
8. Los nombres que generan las librerías (`GS-xxxxxxxxxx`, `Image-xxxxxxxxxx`) son aleatorios: dos ejecuciones no producen PDFs idénticos byte a byte. Si se necesitan salidas reproducibles (tests de snapshot), hay que usar content streams propios con nombres fijos.

## Cómo reproducir

```bash
cd laboratorio/06-integracion-pdf
npm install                       # pdf-lib, @cantoo/pdf-lib, @pdfme/pdf-lib, pdfjs-dist (solo en esta carpeta)
python gen_assets.py 500          # activos raster + escaneos (≈60 MiB en assets/, borrables)
node 01-generar-entradas.mjs 500  # entrada/*.pdf (el escaneado pesa 139 MiB)
node 00-mantenimiento.mjs
node 02-blend-opacidad.mjs
node 03-vector-500.mjs            # ≈3 min (el caso rescomp ingenuo tarda ~100 s)
node 04-raster-500.mjs
node 05-validacion-visual.mjs     # usa Chrome headless + pypdfium2
node 06-rotacion-cropbox.mjs
node 07-web-worker.mjs 500
node --max-old-space-size=4096 08-incremental-cifrado.mjs
```
Variante suelta: `node bench.mjs <variante> <entrada.pdf> [libreria] [--paginas N] [--conservar]`.
Para ahorrar espacio se borraron después de medir: los PDF de salida de más de 8 MiB, `entrada/escaneado_500.pdf`, `assets/por_pagina*/` y los PDF de 500 páginas. Todos se regeneran con los comandos de arriba. En `salida/` quedan muestras de 3 páginas y los PNG de validación.
