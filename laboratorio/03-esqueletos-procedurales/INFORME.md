# Experimento 03: esqueletos de trazo procedurales (sin dataset)

Objetivo: simular un folio escrito a mano con lapicero de tinta azul (solo números, por ejemplo "127") que parezca real y no una fuente. No se usa ningún dataset: la forma de cada dígito, su orden de escritura y la física del bolígrafo están modelados a mano en `generar.py` (unas 750 líneas de Python con numpy, scipy y PIL, determinista con `SEED`).

Ejecución: `python generar.py`. Tarda unos 18 s en total y produce todo `salida/`.

| Archivo | Contenido |
|---|---|
| `salida/hoja.png` | 24 esquinas de página (590×400 px, 300 dpi) con los folios 127 a 150 del escritor A, sobre papel escaneado (grano, texto impreso tenue, rotación leve, blur óptico, JPEG) |
| `salida/hoja-blanco.png` | La misma tinta, píxel por píxel, sobre papel blanco digital limpio |
| `salida/escritores.png` | Tres personas (A, B y C) × folios 127 a 150 |
| `salida/detalle.png` | Folios 131 y 144 ampliados 3x (de 300 dpi), escaneado contra blanco |
| `salida/ejemplo.svg` | Folios 127 a 129 como contornos vectoriales rellenos |
| `salida/raster-vs-vector.png` | Comparación visual del raster contra el SVG renderizado por Chrome headless (extra) |
| `salida/deriva.png` | El escritor A en los folios 1-3, 50-52, 100-102 y 148-150 (extra: muestra la deriva por cansancio) |

## Método paso a paso

1. **Esqueletos.** Cada dígito es una lista de trazos. Cada trazo es una lista de piezas Catmull-Rom centrípetas, y las piezas se unen en esquinas (puntos donde la mano casi se detiene). El orden de los puntos es el orden real de escritura: el 0 empieza arriba y gira antihorario con sobrepaso al cerrar; el 8 es una "S" con retorno; el 5 hace bajada y panza, y la bandera va después; el 9 hace un óvalo antihorario, sube y baja en cola recta.
   Alófonos disponibles:
   - 0 cerrado o abierto
   - 1 con gancho largo o corto
   - 2 con esquina o redondo
   - 3 curvo o de techo plano
   - 4 abierto (2 trazos, sin tocar arriba) o cerrado
   - 7 simple, cruzado o con pico
   - 9 con esquina o sin esquina
2. **Perfil de escritor** (`Writer`, fijo para todo el expediente). Define inclinación, altura (6 a 7.7 mm), ancho relativo, espaciado, tilt de línea base, presión, velocidad, ancho de bolígrafo, color y carga de tinta, nivel de variación, tasa y dirección de saltos de tinta, probabilidad de gota, temblor, alófonos preferidos (90 % de consistencia) y una **deformación de estilo persistente por dígito** (ruido suave sembrado con escritor, dígito y alófono). Esta última hace que "el 3 de esta persona" se reconozca en todas las páginas.
3. **Variación por instancia.** Se aplican tres deformaciones a los puntos de control: una transformación afín aleatoria, un campo de deformación suave (dos ondas sinusoidales) y ruido correlacionado a lo largo del trazo (las esquinas compartidas se mueven juntas). Además, cada dígito recibe escala, rotación y línea base propias (esta última como paseo aleatorio).
   - El **espaciado es visual**: se mide el hueco mínimo entre la cifra anterior y la nueva por franjas de altura, sobre las curvas ya inclinadas. Con un 12 % de probabilidad las cifras casi se tocan.
   - **Deriva**: con el cansancio (folio/total) la escritura gana hasta +4° de inclinación y +20 % de velocidad, pierde un 7 % de tamaño y aumenta su variación. Encima va un "humor del día" (ruido lento sobre el número de página).
4. **Cinemática.** El trazo se remuestrea por longitud de arco cada 0.01 mm. La velocidad de cada pieza combina:
   - una campana de mínimo-jerk (16u²(1−u)²), con pisos de 0.35 al apoyar el bolígrafo en movimiento, 0.10 en las esquinas y 0.6 al despegar;
   - la ley de potencia 2/3, v ∝ (1+κR)^(−1/3), que frena en las curvas cerradas;
   - un suavizado final.
   Integrando se obtienen los tiempos de cada muestra.
   - **Presión**: media del escritor, más ruido lento, más un plus en las bajadas, con rampas de apoyo y de despegue.
   - **Rabito de salida**: con un 25 % de probabilidad o más, el trazo termina en un ganchito curvo y tenue al levantar el bolígrafo.
5. **Bolígrafo y raster.**
   - Ancho: 0.35 a 0.46 mm × f(presión) × (1 − 0.2·velocidad), con cola afinada.
   - Densidad óptica: f(presión) × (1.2 − 0.45·velocidad) × flujo irregular.
   - Gota de tinta al inicio de algunos trazos, o bien arranque seco.
   - Saltos de tinta: la probabilidad crece con velocidad², con la dirección de avance (sobre todo hacia arriba y a la derecha) y con el sentido de giro. El salto vacía una **franja lateral** del trazo, no todo el ancho, como hace la bolita real.
   - Estrías longitudinales y grano de papel (máscara de ruido fino a 4x; pesa más con trazo rápido o presión baja).
   - Bordes un poco más oscuros (surco) y una difusión leve de la tinta en el papel.
   - Rasterización a **4x** con EDT de scipy por trozos de 1.1 mm. Cada píxel pertenece a un solo trozo según la proyección de su longitud de arco, así que no aparecen costuras. Los cruces del trazo consigo mismo y entre trazos suman densidad, como en la tinta real.
   - Color por **Beer-Lambert**: T = exp(−D·k), con k derivado de rgb(30,45,140) más una variación de ±3 % por página. Se submuestrea a 1x y se mezcla multiplicativamente sobre el papel.
6. **SVG.** Cada trazo se convierte en polígonos, cada uno formado por el borde izquierdo más el borde derecho invertido, en segmentos de unos 0.3 mm. El color de cada segmento es la densidad media convertida a color (opacidad equivalente sobre blanco). Los segmentos se solapan una muestra para que no haya costuras, el inicio lleva una tapa redonda y el grupo usa `mix-blend-mode:multiply` para mezclarse con el papel como la tinta.

## Iteraciones (lo que se vio y se corrigió)

1. **Primer render.** Aparecieron cifras desplazadas (el 4 se leía "K") y bandas oscuras en las uniones de trozos.
   - Las cifras desplazadas venían de un bug: el ruido suave se normalizaba con su desviación empírica, y en trazos de 3 puntos eso explotaba hasta trasladar el trazo entero. Se cambió a la desviación teórica del filtro.
   - Las bandas oscuras salían de una regla de pertenencia por índice. Se cambió a pertenencia por la longitud de arco proyectada.
2. **Saltos de tinta.** Cortaban el trazo de borde a borde y parecían una línea punteada. Ahora vacían una franja lateral, con deriva. Además, la cola del trazo desaparecía demasiado y la barra del 4 parecía corta: se suavizó el despegue.
3. **Espaciado.** Se pasó de usar la caja de cada cifra a medir el hueco visual por franjas, ya inclinado, porque la caja no sirve con escritura inclinada. También se acortó el gancho del 1.
4. **Últimos ajustes.** Se agregaron más separación, la difusión de la tinta y los rabitos de salida.

## Autoevaluación de realismo: **7/10** a tamaño real; **6/10** ampliado o comparando muchas páginas

A tamaño real, una página suelta en el visor del PDF pasa por escrita a mano. La inclinación, el gancho del 1, el 4 abierto, la panza del 2 y del 3, las variaciones de presión y la leve irregularidad de la línea base son convincentes. En `escritores.png` las tres personas se distinguen claramente y cada una es coherente consigo misma.

Lo que todavía lo delata, en concreto:

- **Topología fija.** Todas las variantes de un dígito comparten el mismo esqueleto y solo se deforman. Al poner 24 páginas lado a lado se nota que los "1" son primos hermanos demasiado parecidos. Una persona real tiene más eventos raros: un 1 sin gancho, un 7 retocado, un trazo repasado, una cifra corregida encima.
- **Trazo demasiado limpio y uniforme.** El ancho casi no varía, los bordes son demasiado regulares en blanco puro y los extremos quedan redondeados, como en una "fuente monolínea con textura". Faltan la acumulación de tinta (gloop) a mitad del trazo, los hilos de tinta y el leve doble trazo que deja una bolita vieja.
- **Ningún rastro del movimiento entre cifras.** No hay conexiones tenues (ligaduras) cuando el bolígrafo arrastra al pasar de una cifra a otra, cosa frecuente en quien folia rápido, ni el surco o relieve del papel.
- **El cierre del 0** termina a veces en un ganchito interior que se ve algo artificial.
- **Sobre papel blanco digital** cualquier tinta simulada pierde credibilidad, porque se nota que no hay escaneo. La versión escaneada (blur, ruido, JPEG y rotación) gana mucho.
- **La deriva por cansancio** es correcta pero sutil. Entre 127 y 150 casi no se percibe, lo cual es realista; en `deriva.png` se aprecia solo entre el folio 1 y el 150.
- **El texto de fondo** es una simulación propia. Las palabras al azar no afectan al folio, pero un ojo atento lo notaría.

## Raster contra vector

| Medida (escritor A, folios 127-129) | Raster PNG RGBA de la capa de tinta | SVG completo (paso 0.04 mm, segmentos de 0.3 mm) | SVG "lite" (paso 0.1 mm) | SVG más grueso (0.14 mm) |
|---|---|---|---|---|
| Tamaño por folio | **7.6-9.6 KB** | 27.5-37 KB (deflate: unos 8 KB) | 17-22 KB (deflate: unos 4.7 KB) | 12.7 KB (deflate: unos 3.6 KB) |
| Número de paths | – | unos 110 | unos 88 | unos 74 |

Sobre los tamaños: dentro de un PDF los streams se comprimen con Flate, así que el tamaño comparable del SVG es el de la columna "deflate", que queda a la par o por debajo del PNG.

**Fidelidad.** En `raster-vs-vector.png`, a tamaño real los dos son prácticamente indistinguibles: el vector conserva la forma, el ancho variable, las gotas, las colas y los saltos (como segmentos más claros). Ampliado, el vector pierde el grano de papel, las estrías, los bordes oscuros del surco, el salto que vacía solo una franja lateral y la suma de densidad en los cruces. Este último punto se podría recuperar con `mix-blend-mode:multiply` por trazo, pero los solapes internos entre segmentos meten artefactos. El vector se ve "más plano y digital" al hacer zoom, cosa que en un PDF ocurre a menudo.

Ventajas del vector: es nítido a cualquier zoom, pesa poco comprimido y puede generarse directo como operadores de path en pdf-lib sin rasterizar.

Ventajas del raster: tiene toda la textura, la mezcla multiplicativa es exacta (en PDF se usa la imagen con SMask, o el blend mode Multiply en el ExtGState) y la resolución de 300 dpi coincide con la de un escaneo.

## Esfuerzo estimado para producción (y portar a TypeScript)

- **Núcleo** (esqueletos, perfil de escritor, variación, cinemática y atributos): unas 500 líneas de TypeScript puro, sin dependencias, en **2-3 días**. Catmull-Rom, el remuestreo y el ruido suave son triviales. Hace falta un PRNG con semilla (mulberry32 o sfc32) y el filtro gaussiano 1D.
- **Raster en navegador o Node**: la EDT de scipy no existe en JS. Hay dos alternativas:
  - Reemplazarla por un cálculo directo de la distancia a los segmentos del trozo, que es lo mismo que la EDT pero en fuerza bruta acotada. Con unos 45 ms por folio en numpy, en JS con `Float32Array` serían unos 20-60 ms por folio. Un expediente de 500 páginas tomaría 10-30 s, lo que obliga a usar un **Web Worker**.
  - Pintar "dabs" (círculos con alfa por muestra) en un `OffscreenCanvas` 4x con `globalCompositeOperation='multiply'`. Es más simple y rápido, pero pierde la ownership exacta y la suma Beer-Lambert controlada.
  Esta parte lleva **3-4 días**, incluido el grano y las estrías.
- **Integración con pdf-lib**: incrustar un PNG con alfa por página (o paths vectoriales) en la esquina superior derecha, con blend Multiply. Son **1-2 días**.
- **Afinado visual**: más alófonos, eventos raros, ligaduras, calibración del color frente a escaneos reales de expedientes peruanos y una UI para elegir la "persona". Son **3-5 días**.
- **Total: unas 2 semanas** para una versión de producción sólida. El riesgo técnico es bajo porque todo es determinista y no hay modelo ni dataset que distribuir.

## RECOMENDACIÓN

**Adoptar este enfoque procedural como motor base del folio manuscrito, con salida RASTER (PNG con alfa, 300 dpi, mezcla Multiply) por defecto y el vector como opción "liviana".** Las razones:

- No depende de ningún dataset (no hay licencias ni descargas), es determinista por expediente y corre íntegro en el cliente.
- Su principal debilidad, la monotonía topológica, se ataca de forma barata con más alófonos y eventos raros. Unos 10-15 esqueletos más dan mucho retorno.
- El realismo que se gana con el raster está en la textura. Sin embargo, como en tamaño real casi no se distingue, si el tamaño del PDF o el zoom nítido importan más, el SVG/paths con unas 90 piezas por folio es perfectamente aceptable.

Si otro experimento del laboratorio (por ejemplo uno basado en dataset o en un modelo generativo) logra formas más variadas, lo ideal sería **combinar**: usar sus centerlines como esqueletos de entrada para los pasos 3 a 6 de este pipeline. La física del bolígrafo y el modelo de tinta son independientes del origen del esqueleto y son, probablemente, la parte más reutilizable de este experimento.

## Hallazgos adicionales

- **Bug instructivo.** Normalizar el ruido suave por su desviación *empírica* es peligroso en secuencias cortas, como trazos de 2-3 puntos de control: traslada trazos enteros. Hay que usar la desviación teórica del filtro.
- **El espaciado por caja no funciona con escritura inclinada.** Hace falta medir el hueco visual por franjas de altura, como hace el ojo. Aun así, el espaciado medido entre centerlines debe sumar el ancho de la tinta (unas 0.06 unidades de altura) o las cifras "se tocan" de más.
- **El salto de tinta realista es lateral y parcial**, no un corte transversal. El corte completo se lee como una línea punteada artificial.
- **La simulación de escaneo vale tanto como la tinta.** Con apenas σ≈0.55 px de blur, ruido, JPEG con q≈86 y una rotación de unos 0.3°, el mismo trazo pasa de "dibujado" a "fotocopiado o escaneado". Si el PDF de destino es un escaneo, conviene aplicar el blur y el ruido solo a la capa de tinta para igualarla a la página.
- **Beer-Lambert por canal** da gratis el oscurecimiento en cruces, gotas y esquinas lentas, y un azul que se desatura hacia celeste en los tramos rápidos y claros, sin ajustar colores a mano.
- **Rendimiento en Python**: unos 9 ms por folio en geometría y física, y unos 46 ms en el raster 4x.
- **Posición en la página**: el folio se coloca alineando su borde derecho a 70-130 px del borde de la celda, con altura variable. A veces pisa el membrete impreso, lo que es realista, porque los foliadores escriben encima.
