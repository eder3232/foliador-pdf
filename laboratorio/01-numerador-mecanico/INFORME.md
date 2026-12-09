# Experimento 01: simulación de numerador (foliador) mecánico

Carpeta: `laboratorio/01-numerador-mecanico/`

| Archivo | Qué es |
|---|---|
| `generar.py` | Simulador completo, comentado. `python generar.py` tarda unos 35 s y es determinista (lo verifiqué: dos corridas dan PNG idénticos, mismo MD5). |
| `medir_pdf.py` | Arma un **PDF real de 500 páginas** con un sello distinto en cada página y mide cuánto pesa. |
| `salida/hoja.png` | Los folios 000127…000150 en violeta, sobre papel escaneado. |
| `salida/hoja-blanco.png` | Los mismos 24 sellos (mismas impresiones) sobre un PDF nacido digital. |
| `salida/hoja-azul.png` | Extra: igual que `hoja.png`, con tinta azul de sello. |
| `salida/detalle.png` | 4 folios ampliados 3×: violeta recién entintado, violeta con la tinta agotada, azul sobre blanco, y negro con marco y "N°". |
| `salida/parametros.json` | Los parámetros de la máquina y de cada impresión (tinta, presión, posición, accidentes). |
| `salida/prueba-500.pdf` | El PDF de prueba: 500 páginas A4, folios 000001…000500, 3,3 MB. |

---

## 1. Método, paso a paso

Hay **tres niveles de aleatoriedad**, cada uno con su propia semilla derivada de `SEED=127` mediante `rng(etiqueta…)`:

1. **Máquina (lo fijo, igual en todo el expediente).** El "3" de la rueda de unidades tiene siempre la misma muesca. Un sello real es muy consistente, y casi todo el realismo sale de este nivel.
2. **Documento (estado que evoluciona página a página).** La posición, la rotación y el nivel de tinta van correlacionados entre páginas.
3. **Impresión (cada golpe).** Presión, ruido de cobertura, pequeño juego de las ruedas y accidentes.

Las tiradas aleatorias se consumen siempre en el mismo orden. Por eso apagar un efecto con `CFG` no cambia los demás, y cada aporte se puede estudiar por separado.

### Tubería de una impresión

1. **Glifos propios (efecto 1).** Cada dígito se define como polilíneas de línea central (rectas, arcos y una superelipse para el 0) en unidades donde el alto vale 1. No se usa ninguna fuente del sistema. El estilo es grotesco condensado de rueda de numerador:
   - ancho igual a 0,50 del alto;
   - trazo uniforme de 0,135 del alto (unos 0,6 mm);
   - 0 en forma de rectángulo redondeado, 4 cerrado, 1 con bandera y sin base.

   Se rasterizan a 4× con un trazo grueso y luego se suavizan y umbralizan para redondear las aristas, porque la goma moldeada no tiene cantos vivos. Hay también "N" y "°" para el prefijo opcional.
2. **Desgaste fijo por glifo (efecto 7)**, para cada par (rueda, dígito) y en coordenadas del propio glifo:
   - textura fija de la goma (ruido de 0,6 mm, ±9 %);
   - el 50 % de los tipos tiene una zona aplastada que transfiere entre 25 y 45 % menos tinta;
   - 0 a 3 muescas en el borde (en promedio 1,1, según una Poisson), de 0,06 a 0,16 mm, sin tinta.

   Todo queda en caché: el mismo tipo produce siempre el mismo defecto.
3. **Ruedas desalineadas (efecto 2).** Cada rueda tiene un desplazamiento fijo de máquina: dy con σ = 0,12 mm, recortado a ±0,28 mm; dx con σ = 0,04 mm; rotación con σ = 0,9°, recortada a ±1,8°. A eso se suman tres cosas:
   - el **asiento del trinquete por dígito** (σ = 0,035 mm): el "7" de una rueda queda un poco distinto que su "8";
   - un **jitter por impresión** (dy con σ = 0,025 mm, rotación con σ = 0,2°);
   - lo que más aportó: la **altura radial de cada rueda** (±7 %, fija) y su **inclinación axial** (±9 %, fija). Una rueda "alta" imprime siempre más cargada, y un mismo lado del dígito sale siempre más claro. Esto se ve en la hoja: el primer 0 y el "1" siempre algo más claros.
4. **Presión (efecto 4).** Gradiente lineal en una dirección aleatoria por golpe: p0 ~ N(1; 0,06) y pendiente de 0,10 a 0,38. La presión actúa de forma **coherente** sobre tres cosas: la cantidad de tinta, el umbral de huecos y el **grosor del trazo** (más presión, goma más aplastada, trazo más gordo).
5. **Contorno real.** El contorno del tipo se recalcula como umbral del tipo suavizado. El umbral depende de la presión, de la tinta y de un ruido fino de 0,05 mm (fibra del papel). Así sale el borde áspero, y las impresiones recién entintadas salen más gordas.
6. **Agotamiento (efecto 6).** La tinta sigue `L = 0,40 + 0,60·exp(−k/6)`, donde k es el número de páginas desde el último entintado. Se re-entinta cada N páginas, con N sorteado entre 8 y 15 en cada ciclo; el expediente empieza con el sello ya usado. La primera impresión tras entintar tiene "sobretinta": más sangrado y un 8 % más de densidad.
7. **Bordes cargados (efecto 5).** Con la transformada de distancia (EDT) se calcula `borde = 1 + (0,42 + 0,25·(1−L))·exp(−d/0,065 mm)`. Con poca tinta el contorno resalta más, que es lo que se ve en sellos secos.
8. **Cobertura irregular (efecto 3).** Value noise propio: rejilla aleatoria interpolada con B-spline cúbico, varias octavas, normalizado.
   - **Moteado:** 1 + 0,11·n(1,6 mm) + 0,07·n(0,35 mm).
   - **Huecos sin tinta:** umbral sobre un ruido de 0,09 mm combinado con el de 0,35 mm. El umbral depende de la tinta potencial local, `q·borde = L·P·goma·borde`: los huecos aparecen solos donde hay poca tinta o poca presión, no al azar.
9. **Accidentes (efecto 8).** Doble golpe (rebote) con probabilidad del 5 %: copia desplazada unos 0,35 mm con el 32 % de densidad y cobertura parcial. Arrastre con 3,5 %: estela direccional corta. En las 24 páginas hubo 2 dobles golpes (133 y 141) y ningún arrastre; en las 500 páginas, 24 dobles y 15 arrastres.
10. **Posición (efecto 9).** Rotación y posición x/y siguen un proceso AR(1): `v ← 0,82·v + ruido`, más un ruido blanco pequeño. La rotación base del documento está entre −2° y +2°, y la total se recorta a ±4° (en la hoja va de −3,6° a +1,3°). Todo se rota a 4×, se coloca con precisión subpíxel y se reduce a 1× promediando bloques de 4×4.
11. **Papel (efecto 10).** Sangrado gaussiano (0,35 a 0,7 px), un halo leve y una absorción correlacionada con la fibra del papel (±10 %). Luego viene la mezcla **Beer-Lambert**, `salida = papel · T^densidad` con `T = color_tinta/255`, con saturación suave `d → 1,15·tanh(d/1,15)`. Las líneas impresas debajo se ven a través de la tinta: páginas 128, 132 y 138.
12. **Escaneo** (solo en la versión de papel): desenfoque de 0,55 px y ruido de sensor (σ = 1,1). El papel lleva base #f3f0e8, iluminación de baja frecuencia (±1,2 %), fibra y grano. El texto de contexto es texto ficticio en Times de 10 pt a 300 dpi, gris tenue. Es solo contexto, no forma parte del sello.

### Tintas probadas (color a densidad 1 sobre blanco)

| Tinta | RGB | Observación |
|---|---|---|
| Violeta | (104, 58, 160) | La más convincente: la gradación de lila a morado al agotarse "lee" como sello de oficina. |
| Azul de sello | (40, 78, 172) | Muy creíble sobre papel; sobre blanco puro parece algo más "digital". |
| Negro (opcional) | (52, 52, 58) | Se ve bien, pero se confunde con texto impreso. No lo recomendaría por defecto. |

### Opcionales

- **Marco de la base** (`marco=True`). Solo imprime donde la presión supera 1,02, así que aparece como trazos parciales en el lado más presionado. En la primera versión salía con aspecto de "línea discontinua" y se corrigió con ruido de baja frecuencia. **Recomiendo dejarlo apagado:** suma poco y solo corresponde a ciertos modelos de numerador.
- **"N°"** (`prefijo_no=True`), como dado fijo, sin desalineación de rueda. Está apagado en las hojas por la regla de "solo números" y aparece únicamente en `detalle.png` como demostración.

---

## 2. Iteraciones (lo que vi y lo que cambié)

1. **Versión 1.** Glifos y tubería completa.
   - Bien: la consistencia entre páginas y el ciclo de tinta.
   - Mal: el contorno era una curva vectorial perfecta (delataba lo digital); el texto de fondo, hecho con bloques rectangulares, parecía un código de barras; la rotación era demasiado tímida (±1,5°); el marco parecía una línea punteada.
2. **Versión 2.** Contorno recalculado como umbral con ruido fino, que depende de la presión; rotación ampliada; marco con ruido de baja frecuencia. El contorno áspero fue la mejora individual más grande.
3. **Versión 3.** Texto real de fondo (contexto verosímil). **Altura e inclinación fijas por rueda**, segunda mejora más notable: da "personalidad de máquina".
4. **Versión 4.** Las impresiones recién entintadas salían casi negras y se corrigió con saturación de densidad (tanh). Además, el grosor del trazo depende de la tinta: entintado, más gordo; seco, más fino.
5. **Verificación en PDF.** El PDF de 500 páginas abre en poppler (`pdftoppm`/`pdfinfo`). Revisé visualmente las páginas 1 y 437.

---

## 3. ¿Qué tan real se ve? (autoevaluación honesta)

| Contexto | Nota (1–10) |
|---|---|
| Papel escaneado, tamaño normal (100 %) | **7** |
| Papel escaneado, ampliado 3× | **6** |
| PDF nacido digital (fondo blanco) | **5,5** |

**Lo que funciona:** se nota que las 24 páginas las hizo *la misma máquina*. El ciclo de tinta (de oscuro a lila con huecos, y otra vez oscuro) es muy de oficina. La deriva de posición y rotación es suave. La transparencia sobre las líneas impresas convence.

**Lo que todavía lo delata:**

- **Geometría demasiado perfecta.** Los arcos son matemáticos y el grosor del trazo es idéntico en todo el dígito. Un tipo de goma real tiene pequeñas asimetrías y terminales cortados con otro ángulo. Lo arreglaría digitalizar (vectorizar) los dígitos de un numerador real escaneado.
- **Los huecos parecen "ruido".** En un sello seco real los huecos siguen la textura del papel, son alargados y forman parches más grandes. Aquí son puntos isotrópicos.
- **Halo uniforme.** El sangrado real es anisotrópico (sigue la fibra) y casi nulo en papel bond satinado.
- **Sobre blanco digital hay una contradicción de fondo.** Un sello "físico" encima de una página digital impecable no engaña a un ojo atento: no hay papel, ni escaneo, ni sombra. Ahí es más un estilo estético que una simulación.
- **Salto de tinta muy marcado.** Pasar de 0,53 a 1,00 al re-entintar es fiel a la física, pero llama la atención en una vista de rejilla.
- **Arrastre poco natural.** Es una estela simple; un arrastre real deforma el contorno. Con una probabilidad tan baja casi no importa.

---

## 4. Cómo llevarlo a PDF

### Raster o vector

- **Vector puro** (rutas del contorno con jitter): pesaría alrededor de 1–2 KB por página y sería nítido a cualquier zoom. Pero pierde lo que da el realismo (moteado, huecos, bordes cargados) y se ve "tipográfico". **No sirve para este estilo.**
- **Raster (recomendado):** una máscara de densidad en escala de grises a 300 dpi como **/SMask**, sobre una imagen base de 8×8 px del color de la tinta, pintada con `ExtGState /BM /Multiply`. Así la tinta transparenta el contenido de la página (texto o líneas), igual que en la simulación. El alfa se calcula desde la densidad como `a = (1 − T^d)/(1 − T)` para que la luminancia coincida con Beer-Lambert. `medir_pdf.py` lo implementa a mano: el PDF lo escribe el propio script, sin librerías.

### Tamaños medidos (500 sellos reales, unos 11 900 px por sello recortado, ≈ 245×50 px)

| Codificación de la máscara | KB por sello | Estimación para 500 páginas |
|---|---|---|
| 8 bit, Flate + predictor PNG "Up" (la del PDF de prueba) | **5,7** | **3,3 MB** (medido: `prueba-500.pdf` pesa 3 331 KB) |
| 4 bit (16 niveles), Flate | 2,5 | ≈ 1,3 MB |
| JPEG en gris, q = 75 | 3,9 | ≈ 2,0 MB (artefactos en el borde: no lo recomiendo) |
| PNG optimizado (referencia) | 5,6 | ≈ 2,8 MB |

**Conclusión:** con un sello único por página (la opción más realista), 500 páginas suman unos **1,3–3,3 MB**. No llega ni de lejos a "decenas de MB". El problema solo aparecería si se incrustara el sello en RGBA a 600 dpi, o la página entera como imagen.

### Reutilización de imágenes (si hiciera falta bajar más)

- **Biblioteca por glifo.** Se generan 6 ruedas × 10 dígitos × 3 niveles de tinta × 2 variantes = 360 máscaras pequeñas de unos 1 KB cada una, compartidas como XObjects. En total son unos **0,36 MB fijos** más unos 150 bytes por página (6 `Do` con su matriz). 500 páginas quedarían en **≈ 0,45 MB**. Para que la presión siga siendo coherente, cada glifo usa el nivel de tinta que le toca (L·P en su centro).
  - Coste: la misma textura se repite (sobre todo en los "000" iniciales, que salen en todas las páginas), y se pierden el doble golpe y el ruido continuo entre dígitos.
  - Mitigación: 3–4 variantes por glifo, más rotación y desplazamiento propios en la matriz de cada `Do`, que son gratis en vector.
- **Dígitos fijos de la izquierda.** Los "000" o "0001" se repiten durante cientos de páginas. Se pueden compartir unas pocas variantes y dejar únicas solo las 2 o 3 ruedas que cambian.
- **Mi recomendación:** un sello único por página a 8 bit (o 4 bit si el tamaño importa). Ya es pequeño, y la reutilización por glifo complica el código a cambio de ahorrar unos 2–3 MB en un expediente de 500 páginas.

### Rendimiento

En Python con numpy, a supersampling 4×, cada sello tarda **≈ 0,30 s**: 500 páginas son unos 2,5 min en un solo hilo.

Para la app Next.js habría que portarlo a TypeScript en un Web Worker, o en el servidor. Todo es aritmética de arrays: value noise, desenfoque gaussiano separable, EDT con el algoritmo de Felzenszwalb y rotación bilineal. Estimaciones:

- Con supersampling 3× (casi sin pérdida visual): unos 60–120 ms por sello en JS, es decir, 30–60 s para 500 páginas, en paralelo con varios workers.
- Otra opción: precalcular las texturas fijas de máquina (glifo y desgaste) una sola vez y hacer por página solo el ruido y la composición.

---

## 5. Esfuerzo estimado para producción

| Tarea | Días |
|---|---|
| Portar el motor a TS (ruido, EDT, gaussiano, rotación, composición), determinista por semilla | 3–4 |
| Emisión al PDF (SMask + Multiply) con la librería del proyecto, posición y rotación de página, páginas giradas | 1–2 |
| Afinar los glifos (idealmente vectorizando un numerador real) y los parámetros por tinta | 1–2 |
| UI (tinta, intensidad del desgaste, "limpio / normal / gastado", semilla), vista previa y pruebas | 2 |
| **Total** | **≈ 7–10 días**, una persona |

---

## 6. Recomendación

**SÍ, con condiciones:**

1. Ofrecerlo como **estilo opcional** ("Numerador mecánico"), con **violeta** por defecto y azul como alternativa. El negro solo si se pide.
2. **Solo números**, con 6 ruedas y ceros a la izquierda. "N°" y marco apagados por defecto: el código los soporta, pero el "N°" rompe la regla de solo números.
3. Raster por página: SMask a 300 dpi en 8 bit (o 4 bit), con modo Multiply. Presupuesto: ≤ 6 KB por página.
4. Preajustes de intensidad con valores conservadores. "Normal" debería ser más suave que esta demostración: un desgaste exagerado parece efecto de Instagram.
5. Semilla por documento: el mismo expediente da siempre los mismos sellos, y volver a foliar no cambia el aspecto.
6. Para PDF nacidos digitales, avisar de que el efecto se ve más artificial, o usar el preajuste "limpio".

---

## 7. Hallazgos adicionales

- **La coherencia pesa más que el detalle.** Las dos mejoras más grandes vinieron de efectos *fijos y correlacionados*: la altura e inclinación por rueda y el umbral del contorno ligado a la presión. Añadir más ruido independiente lo empeoraba.
- **La saturación de densidad es imprescindible.** Sin ella, el violeta recién entintado se va a casi negro y deja de parecer violeta.
- **El borde áspero tiene que generarse a 4×.** Si se genera a 1×, parece pixelado; a 4× y reducido, parece fibra.
- **Determinismo.** Todo sale de `SEED` y de etiquetas hasheadas con `crc32`, nunca de `hash()` de Python, que cambia entre ejecuciones. Esto se puede portar tal cual a JS con un PRNG con semilla, por ejemplo mulberry32 o PCG.
- **SMask con resolución distinta de la imagen base.** El PDF lo permite (base de 8×8 de color plano, máscara de 245×50) y poppler lo renderiza bien. Conviene **verificarlo también en Acrobat, Chrome (PDFium) y pdf.js** antes de producción. Si algún visor falla, la alternativa es una imagen base del mismo tamaño con color constante, que comprime casi a cero con Flate.
- **Cuidado institucional.** Un folio que *imita* un numerador físico puede leerse como que la foliación se hizo a mano en mesa de partes. Para expedientes con valor legal convendría que la app deje claro (en metadatos o en una nota) que la foliación es digital. Lo dejo como consideración de producto, no como un análisis legal.
