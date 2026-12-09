# Experimento 04: trazos reales del dataset UJI Pen Characters con simulación de bolígrafo

## 1. Datos

| | Versión 1 | Versión 2 (la que se usó) |
|---|---|---|
| Página | https://archive.ics.uci.edu/dataset/160/uji+pen+characters | https://archive.ics.uci.edu/dataset/177 |
| Descarga | https://archive.ics.uci.edu/static/public/160/uji+pen+characters.zip | https://archive.ics.uci.edu/static/public/177/uji+pen+characters+version+2.zip |
| Archivo local | `datos/uji_v1.zip` (289 046 bytes) | `datos/uji_v2.zip` (2 304 811 bytes) |
| Contenido | 11 archivos `UJIpenchars-w01..w11` + `uji.names` | `ujipenchars2.txt` (7,1 MB) + `uji2.names` |
| Licencia (verificada en la página de cada dataset) | CC BY 4.0 | CC BY 4.0 |
| DOI | 10.24432/C5731G | 10.24432/C5FG8S |

Las dos descargas funcionaron al primer intento. Los zips se extrajeron como bytes en `datos/v1/` y `datos/v2/`, y solo se leyeron como texto desde scripts que están fuera de `datos/`. Todo se ejecutó con `python -I`. No se ejecutó nada del zip.

**Atribución requerida** (CC BY 4.0). Hay que incluirla en la app, por ejemplo en "Acerca de / Créditos":

> Trazos de dígitos derivados de *UJI Pen Characters (Version 2)*, M. Castro, D. Llorens, A. Marzal y J. Vilar (2008), UCI Machine Learning Repository, https://doi.org/10.24432/C5FG8S, bajo licencia CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modificados: suavizados, remuestreados y deformados.

La v1 es un subconjunto de la v2: los 11 escritores de la primera fase en la UJI. Basta con usar la v2.

## 2. Calidad de los datos (`analisis.py`)

- **Formato**: `WORD <car> <conjunto>_<sitio>_<Wnn>-<rep>`, luego `NUMSTROKES k` y una línea `POINTS n # x y x y …` por trazo. Las coordenadas son enteras y la Y crece hacia abajo. Hay dos escalas según el sitio: UJI = 100 unidades/mm y UPV = 152 unidades/mm. El parser las convierte a mm.
- **Cantidad**: 60 escritores × 10 dígitos × **solo 2 muestras** = 1200 dígitos.
- **Sin marcas de tiempo ni presión**: solo X,Y, lo que confirma el `uji2.names`. El digitalizador (stylus de una Tablet PC) muestrea a ritmo fijo, así que la **distancia entre puntos consecutivos sirve como proxy de la velocidad**. Es aprovechable. Distancia entre puntos: p10 0,13 mm, mediana 0,26 mm, p90 0,51 mm. Mediana de 46 puntos por trazo.
- **Ruido**: en promedio el 14 % de los puntos son duplicados consecutivos. Con frecuencia aparecen en pares, incluso a velocidad alta, así que parece un artefacto de adquisición y no una pausa del lápiz. Por eso se eliminan, y la velocidad se suaviza bastante (es un proxy aproximado). Hay ganchos de apoyo y levantado algo más grandes que con papel (stylus sobre vidrio). A 0,26 mm entre puntos, la resolución basta para un dígito de 7 mm después de suavizar con spline.
- **Tamaño**: alto mediano 5,3 mm (p10 3,9 mm, p90 7,8 mm). Las cajas de captura miden 13,6 × 20,4 mm.
- **Estilo español, relevante para Perú**:
  - **1**: 101/120 con "bandera" larga (el `1` europeo de capucha), 15 como palo simple. En Perú es habitual el 1 con bandera, aunque suele ser más corta. Aquí a veces es tan larga que recuerda a una "Λ" o a un 7.
  - **7**: 107/120 **con barra** (2 trazos). En Perú el 7 cruzado se usa pero no es mayoritario. Conviene elegir escritores según esto, o quitar el segundo trazo del 7.
  - **4**: 60 abiertos de un trazo y 60 de dos trazos.
  - **9**: 103/120 con cola recta.
  - Un escritor (W19) dibuja el 1, el 4 y el 9 con base o pie, lo que es raro en Perú.

`salida/muestras-crudas.png` muestra 6 escritores (W01, W07, W18, W19, W54, W60), con sus 2 muestras de cada dígito tal como vienen: línea negra de 1 px y puntos de muestreo en rojo.

## 3. Método (`uji_parser.py`, `generar.py`)

1. **Parser** (`uji_parser.py`): lee el archivo como texto, valida cada número y convierte a mm según el sitio. Filtra los dígitos 0–9 por escritor.
2. **Preproceso por trazo**:
   - Quita los puntos duplicados.
   - Recorta los ganchos de inicio y fin: tramo de menos del 7 % del alto que se desvía más de 70° del siguiente.
   - Aplica un spline cúbico de suavizado (`splprep`) parametrizado por el índice de muestra (que equivale al tiempo).
   - Remuestrea cada 0,01 mm, conservando la velocidad |dp/du| de cada punto.
   - Normaliza a esquina inferior izquierda (0,0).
3. **Perfil = un escritor del dataset** (coherencia). En cada aparición de un dígito:
   - Se elige al azar una de sus 2 muestras.
   - Se le aplica una deformación suave: suma de 3 senoides 2D de baja frecuencia, con amplitud de aproximadamente 1,6 % del alto.
   - Escala ±3,5 %, rotación ±1,5° y línea base ±3,5 % del alto.
   - La altura de los dígitos atípicos se acerca a la mediana del escritor (exponente 0,6), porque algunos 0 del dataset son enormes.
   - Espaciado entre dígitos de aproximadamente 0,22 × alto ± 18 %.
4. **Deriva entre páginas**: paseo aleatorio amortiguado (AR(1), factor 0,8) de escala, rotación, inclinación, posición x/y, espaciado y presión. Consecutivos 127→150 de un mismo escritor.
5. **Bolígrafo** (rasterizado a 4x con un árbol KD sobre la línea central densa; para cada píxel se toma la muestra más cercana):
   - Ancho nominal de 0,34 mm, modulado por la presión (+) y la velocidad (−). Queda en aproximadamente 0,3–0,4 mm.
   - Presión simulada: entrada rápida (0,3 mm), salida larga (0,8 mm) y ruido lento. Afinamiento al levantar: el ancho baja a aproximadamente 50 % en los últimos 0,45 mm.
   - Densidad: depende de la presión y la velocidad, es algo mayor en trazos descendentes y aumenta en giros cerrados (acumulación de tinta).
   - Saltos de tinta: umbral sobre el diente del papel más una textura de estrías alineada con el trazo (ruido indexado por arco y distancia transversal). Son más frecuentes donde el trazo es rápido o la presión es baja, y aclaran sin borrar del todo.
   - Gota al inicio en aproximadamente 20 % de los trazos.
   - Perfil transversal con bordes un poco más oscuros que el centro.
   - Cruces más oscuros (composición 1−∏(1−a)).
6. **Color**: rgb(30,45,140) con variación de ±4 por folio. Mezcla multiplicativa sobre el papel.
7. **Papel escaneado**:
   - Base #f3f0e8, variación lenta de luminancia y grano fino.
   - Texto impreso tenue (Times/Arial gris): un encabezado genérico arriba a la izquierda y el cuerpo abajo, respetando el margen derecho. Si una línea del encabezado chocaría con el folio, se omite.
   - Desenfoque de escáner de 0,35 px en la tinta y 0,55 px en el texto, más ruido.
   - `hoja-blanco.png` es igual pero sobre blanco digital, sin desenfoque ni ruido.

Ejecución: `python -I generar.py` (unos 20 s). Con `--json` además exporta los trazos empaquetados. `_arranque.py` añade, con `-I`, solo el site-packages de usuario (donde están numpy, PIL y scipy) y la carpeta de los scripts.

Iteraciones (6):

| # | Problema | Cambio |
|---|---|---|
| 1 | Tinta pálida y ancha (parecía rotulador), gotas como puntos pegados, texto de fondo debajo del folio | — |
| 2 | — | Tinta más densa y fina; saltos como estrías; texto fuera de la zona del folio |
| 3 | 0 gigantes, ondulación visible en el 3 | Afinamiento final, normalización de altura, recortes centrados |
| 4 | — | Deformación más suave, gotas más discretas, menos influencia de la velocidad |
| 5–6 | El fondo de bloques "censurados" no convencía | Texto real con fuente tipográfica y encabezado que evita el folio |

## 4. Autoevaluación de realismo: **7/10**

**Lo que funciona.** La forma de los dígitos es indiscutiblemente humana porque viene de trazos reales: arranques, bandera del 1, cierre del 0 y del 9, proporciones irregulares. La coherencia de escritor a lo largo de 24 folios convence. A tamaño real (300 dpi, 100 %) el trazo pasa por bolígrafo, sobre todo en `hoja-blanco.png` y en `hoja.png` vista a 1:1.

**Lo que lo delata:**
- **Solo 2 muestras por dígito y escritor.** El "1", presente en los 24 folios, se reconoce como el mismo molde con ligeras variaciones. Un ojo atento que compare folios seguidos nota el clon. La deformación ayuda, pero no reemplaza variación real.
- **Ampliado 3x** (`detalle.png`) el trazo es demasiado limpio y uniforme. Parece más un gel o roller fino que un bolígrafo barato: le falta la irregularidad de la bolita (líneas dobles por surco, grumos y hilos de tinta en las curvas), el relieve del surco y las acumulaciones grandes.
- El 0 y otros bucles rápidos salen algo más claros. Es plausible, pero a veces exagerado.
- **Espaciado entre dígitos**: el dataset tiene caracteres aislados, así que no hay datos de cómo encadena cada escritor. El espaciado es paramétrico y a veces los dígitos quedan muy juntos (p. ej. el "144" de W07) o algo separados.
- **Estilo español**: el 7 cruzado y el 1 de bandera larga pueden leerse como "extranjeros" en un expediente peruano. Con algunos escritores el 1 se parece a un 7.
- El fondo "escaneado" es aceptable pero simple: no hay moiré, compresión JPEG, sombra de borde ni inclinación de hoja.

## 5. ¿Alcanzan los datos o hace falta captura propia?

**Alcanzan para un prototipo serio, no para la mejor calidad.**
- Para la forma: sí, 60 escritores reales con estilos variados.
- Para variedad dentro de un escritor: no. 2 muestras son pocas para foliar 300 páginas sin que se note la repetición.

Lo ideal es una **captura propia breve**: 1–3 personas peruanas, 10–15 repeticiones de cada dígito, idealmente escribiendo números completos ("127", "128"…) para obtener el espaciado y las ligaduras reales. Se puede hacer con una tablet o un celular con stylus en una página web (`pointermove` con `timeStamp` y `pressure`), lo que además da tiempo y presión reales, que el UJI no tiene. Son unas 2 h de captura por persona. Una opción intermedia es mezclar UJI (la forma base de varios escritores) con unas pocas muestras propias del 1, el 7 y el 4 en estilo peruano.

## 6. Esfuerzo para producción y empaquetado en la app

**Empaquetado medido** (salida de `--json`):
- Trazos ya suavizados, remuestreados cada aproximadamente 0,25 mm, normalizados a alto 1000, enteros, con la velocidad cuantizada (0–255) por punto.
- **1 escritor (20 dígitos): 15 KB en JSON, unos 6 KB con gzip.**
- **Los 60 escritores: 797 KB en JSON, 322 KB con gzip.**
- Una selección curada de 6–8 escritores daría unos 100 KB, o unos 40 KB con gzip. Con un formato binario (Int16 delta) o un paso mayor (0,4 mm, reconstruyendo con Catmull-Rom) bajaría a la mitad.
- Archivos de ejemplo: `salida/_digitos-1escritor.json` y `salida/_digitos-todos.json`.

**Implementación en la app** (Next.js, TypeScript):
1. Portar `componer` (elegir muestra, deformar, escala, rotación, deriva) y el pincel a TypeScript. Son unas 300 líneas.
2. Elegir la salida para el PDF:
   - **(a) Raster**: renderizar a canvas u OffscreenCanvas a 300–600 dpi y estampar un PNG con fondo transparente en pdf-lib. Mantiene todo el realismo (saltos, gotas, perfil). Pesa unos 15–40 KB por folio.
   - **(b) Vectorial**: polígonos de contorno con ancho variable y opacidad. Es mucho más liviano y nítido, pero pierde la textura de saltos. Una mezcla posible: vector más una máscara pequeña de ruido.
3. Determinismo: semilla = hash(id del documento, número de página), como aquí.
4. **Esfuerzo estimado**: 2–4 días para portar y ajustar el pincel en canvas, 1 día para curar escritores (descartar los de 7 cruzado o 1 con pie si se quiere "estilo Perú") y 0,5 día para atribución y licencia. Si se hace captura propia, sumar 2–3 días.

## 7. Recomendación

**Adoptar este enfoque, trazos reales más pincel físico, como base del folio manuscrito.** Es el que mejor resuelve lo difícil: que la forma no parezca una fuente.

Para producción:
- Usar el UJI v2 (CC BY 4.0, con atribución) solo con 6–8 escritores curados. Preferir los que tienen el 1 de bandera corta o recta y, si se desea, el 7 sin barra (12 de 120 muestras; o quitar el segundo trazo del 7).
- Empaquetarlo como JSON de unos 100 KB, cargado bajo demanda.
- Renderizar en raster a 600 dpi con este pincel.
- En paralelo, planificar una **captura propia pequeña** (con tiempo y presión) para multiplicar la variedad por escritor. Es la mejora de realismo más rentable.
- No invertir más en el pincel hasta tener esa variedad, porque la repetición del molde se nota antes que el trazo.

## 8. Hallazgos adicionales

- El UJI tiene 2 escalas por sitio (100 vs 152 unidades/mm). Sin convertir, los escritores de la UPV salen 1,5x más grandes.
- Hay algunos puntos con coordenadas negativas y trazos que salen de la caja. No afectan porque se normaliza por la caja del dígito.
- Usar el **índice de muestra como tiempo** permite deducir la velocidad y, de ahí, el ancho y la densidad. Eso da variaciones de tinta coherentes con el gesto (más tinta en los arranques lentos y en las curvas cerradas) sin necesidad de presión real.
- El rasterizado con árbol KD sobre la línea central es rápido (unos 0,2 s por celda de 590×400 a 4x; 96 celdas en unos 20 s) y se traslada directo a un shader o a un canvas por píxel si se quiere en el navegador.
- Al colocar el folio conviene respetar el espacio libre (no escribir sobre texto). En la app se podría detectar el área en blanco de la esquina antes de estampar.
- Que W07 tenga el 1 con bandera y el 7 cruzado es típico de España. W18 y W54 se ven más "neutros" para un lector peruano.

## Archivos

- `uji_parser.py`: parser del formato.
- `analisis.py`: estadísticas de calidad.
- `generar.py`: generador.
- `_arranque.py`: soporte para ejecutar con `-I`.
- `salida/muestras-crudas.png`, `salida/hoja.png`, `salida/hoja-blanco.png`, `salida/escritores.png` (W07, W18, W54), `salida/detalle.png`.
- `salida/_digitos-*.json`: empaquetado de ejemplo.
- `datos/`: zips descargados y sus extracciones.
