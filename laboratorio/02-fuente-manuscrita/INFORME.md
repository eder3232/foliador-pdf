# Experimento 02: línea base con fuentes manuscritas

**Pregunta.** ¿Puede una fuente "manuscrita" del sistema, tal cual o con trucos, pasar por un folio
escrito a mano con lapicero azul (solo números, p. ej. `127`) en una página escaneada?

**Respuesta corta.** Con trucos, un folio suelto **pasa a primera vista**. Una serie de folios
consecutivos **se delata**: cada dígito repite siempre la misma forma (la misma bandera del "1", el
mismo ganchito al pie del "7") y el trazo tiene puntas de rotulador, no de bolígrafo. Además, la
licencia de las fuentes de Windows impide distribuirlas en una web app. **Recomendación: no adoptar
este enfoque como solución final.** Solo sirve como respaldo de baja calidad, y solo si se cambia a
una fuente con licencia libre (ver más abajo).

## Archivos

| Archivo | Contenido |
|---|---|
| `generar.py` | Generador comentado y determinista (semilla 20261209). `python generar.py [inkfree\|segoepr\|segoesc\|mvboli]` |
| `salida/hoja.png` | Rejilla 4×6, folios 127…150, Ink Free **con trucos** |
| `salida/hoja-ingenua.png` | La misma rejilla con **el mismo fondo**, pero la fuente tal cual (control negativo) |
| `salida/detalle.png` | Folios 127, 132, 137 y 149 de `hoja.png` ampliados 3× |
| `salida/comparacion-fuentes.png` | Las 4 fuentes, versión ingenua frente a 4 folios con trucos |
| `salida/metricas.txt` | IoU entre repeticiones del mismo dígito |

## Método

- **Resolución.** 300 dpi (1 mm = 11,81 px). La tinta se dibuja con supersampling 4× y se reduce
  promediando bloques.
- **Celda.** 590×400 px (≈ 5 × 3,4 cm): la esquina superior derecha de una página. El folio va
  centrado a unos 13 mm del borde superior y 17 mm del derecho. El centro se calcula sobre la caja de
  la tinta, no sobre la del texto, porque las *bearings* cambian mucho de una fuente a otra.
- **Fondo.**
  - Papel de base ≈ #f3f0e8, con un tinte que varía un poco por página.
  - Iluminación irregular de baja frecuencia y fibra fina.
  - Texto impreso tenue: pseudopalabras en Times de 11–12 pt, un membrete opcional arriba a la
    izquierda y el cuerpo de texto abajo. La primera versión usaba bloques rayados, que parecían
    códigos de barras, y se descartó.
  - Al final, efecto de escáner sobre toda la celda, tinta incluida: desenfoque σ = 0,5 px, grano y
    un paso por JPEG con calidad 88.
- **Tinta.** Azul ≈ rgb(30,45,140) ± 4 por folio, con **mezcla multiplicativa**:
  `fondo × (1 − α·(1 − tinta/255))`.
- **Altura del dígito.** 7 mm, calibrada con la caja del "0" de cada fuente.
- **Representación interna.** Cada glifo se pasa a un **campo de distancia con signo (SDF)**. Las
  deformaciones se aplican a la SDF y el grosor se controla desplazando su contorno. Así el borde
  queda siempre limpio y antialiasado, y el grosor no depende de la fuente.

### Trucos implementados (todos en `TRUCOS` dentro de `generar.py`)

1. **Variación por dígito:**
   - rotación con σ = 3,5°;
   - escala ±6 % y aspecto ±5 %;
   - inclinación de la mano de 6° (×0,6–1,2) ± 2°;
   - salto de línea base con σ = 3,5 % de H;
   - avance ×0,93 ± 6 % de H.

   Además, todo el número rota con σ = 2,5° y su posición en la página varía con σ = 2,5 mm.
2. **Deformación elástica suave** por glifo: un campo de desplazamiento de ruido gaussiano filtrado,
   con amplitud de 3 % de H y escala espacial de 22 % de H, aplicado a la SDF con `map_coordinates`.
3. **Grosor de bolígrafo:**
   - se lleva el trazo de la fuente a 0,42 mm (±10 % por folio);
   - se "uniforma" el grosor propio de la fuente (offset local de la SDF con el semiancho estimado,
     `uniformar=0.75`);
   - se añade una "presión" variable a lo largo del trazo (±10 % del grosor);
   - el borde lleva una rugosidad leve.
4. **Textura de tinta:** densidad irregular a dos escalas (−10 %), presión general del folio
   (×0,86–1,0), **saltos de tinta** (≈ 1,2 % del trazo baja al 35 %) y, como mucho, una **gota**
   (acumulación de tinta) por número, en un extremo de trazo.
5. **"7" latino con barra.** Se añade como unión de SDF en las fuentes cuyo 7 no la trae. Ink Free ya
   la trae; en la primera iteración la barra salió duplicada.

### Iteraciones

1. **v1.** El texto de fondo parecía un código de barras. En Ink Free el 7 salía con doble barra (la
   suya más la añadida). Los recortes no estaban centrados porque Segoe Print tiene una *bearing*
   superior enorme.
2. **v2.** Texto en Times, centrado por la tinta y barra del 7 solo donde falta. Mejora clara del
   contexto.
3. **v3.** Se añadió la uniformización del grosor. Al medirlo, se vio que la variación propia de la
   fuente en la cresta es pequeña (p10–p90 ≈ ±10 %). El aspecto de "rotulador" viene sobre todo de
   los **remates romos y abultados** de Ink Free, y esos no se corrigen con un offset.
4. **v4.** Presión reducida de 18 % a 10 % y texto de fondo más tenue. Es la versión final.

## Resultados por fuente (ver `comparacion-fuentes.png`)

| Fuente | Ingenua | Con trucos | Comentario |
|---|---|---|---|
| **Ink Free** | 2/10 | **4,5/10** | Es la mejor. Trazo fino y de aspecto suelto, 7 ya cruzado (latino) y "1" con bandera larga. Remates de rotulador y formas idénticas en cada repetición. |
| Segoe Print | 1/10 | 3/10 | El trazo original es grueso (≈ 0,9 mm a 7 mm de altura): parece plumón. El "1" lleva **pie con serifa**, raro a mano en Perú, y los trucos lo hacen chocar con el "2" ("12" se pega). El "3" tiene el techo plano, de estilo tipográfico. |
| Segoe Script | 1/10 | 3/10 | En la práctica, sus **dígitos son los mismos que los de Segoe Print** (visualmente idénticos). No aporta una variante nueva. |
| MV Boli | 1/10 | 2/10 | Cursiva de cómic. Su "1" es una diagonal con bandera larga que se **confunde con un 7**: "147" se lee "747". **Descartada por riesgo de lectura errónea del folio.** |

## Qué lo delata (con trucos, Ink Free)

1. **El mismo glifo repetido.** Este es el problema principal. La deformación elástica y la
   transformación afín cambian la *geometría*, pero la *topología y los gestos* quedan iguales.
   - Los 24 "1" tienen la misma bandera, larga y con el mismo ángulo de entrada.
   - Los tres "7" (127, 137 y 147) terminan con el **mismo ganchito al pie** propio de Ink Free.
   - Los "4" son siempre abiertos, con el mismo travesaño largo.

   Al ver la hoja completa, el ojo empareja los dígitos enseguida. Una persona real también repite
   formas, pero varía el arranque, la longitud de la bandera, el cierre de los bucles y la presión.
   - *Medida:* el IoU medio entre los 24 "1" de centenas, alineados por centroide, es 1,000 en la
     versión ingenua y 0,325 con trucos.
   - Es decir, la geometría sí varía bastante; lo que no varía es el **gesto**. El IoU no capta eso,
     así que no sirve como criterio de realismo.
2. **Trazo de rotulador, no de bolígrafo.** Ink Free imita un plumón. Los remates son romos y algo
   abultados (base del "1", final del "3" y del "2") y el ancho es demasiado constante. Un bolígrafo
   real es más fino y pareja en el centro del trazo, a veces deja una gota de tinta al *empezar* y se
   aclara al *levantar* la mano. Con un glifo rasterizado **no se sabe la dirección ni el orden del
   trazo**, así que estos efectos no se pueden ubicar bien. Por eso los saltos de tinta salen como
   motas y no como estrías a lo largo del recorrido.
3. **Formas de dígitos.** Las de Ink Free son aceptables para Perú: 7 cruzado y 1 con bandera.
   Segoe y MV Boli tienen rasgos tipográficos o anglosajones (1 con pie, 3 de techo plano, 1 tipo 7).
4. **Demasiada regularidad.** En la versión ingenua se ven la misma posición, la línea base perfecta,
   la tinta plana y la misma altura en los 24 folios: se nota de inmediato. Los trucos lo corrigen
   bien. Esta parte del enfoque **sí funciona**.

## Autoevaluación de realismo (1–10)

- `hoja-ingenua.png`: **2/10**. Se reconoce enseguida como texto tipográfico.
- `hoja.png`, un folio aislado visto a tamaño real: **5/10**. Pasa una mirada rápida.
- `hoja.png`, la serie completa o `detalle.png`: **4/10**. Se delata por las repeticiones y por las
  puntas de rotulador.

## Recomendación

**No adoptar la fuente manuscrita como enfoque final.** Como mucho, sirve **con condiciones**, como
modo "rápido" o de respaldo:

- usar una fuente con **licencia libre (OFL)**, nunca una de Windows (ver la sección de licencias);
- aplicar siempre los trucos (variación por dígito, deformación de la SDF, grosor de bolígrafo,
  textura y posición), porque la versión ingenua es inaceptable;
- tener **varias variantes por dígito**, de 2 a 4 fuentes OFL o alternativas de glifos, elegidas al
  azar sin repetir de forma consecutiva. Es el único truco que ataca el problema principal, la
  repetición del gesto. No se probó aquí porque las 4 fuentes del sistema no tienen formas
  compatibles entre sí: Segoe Print y Segoe Script comparten dígitos y MV Boli es ilegible.

Para el realismo que busca el proyecto conviene invertir en **trazos procedurales**: esqueletos de
dígito como curvas con dirección, ancho y presión a lo largo del recorrido. Desde ahí sí se modelan
el arranque con gota, el levantamiento, las estrías del bolígrafo y una variación real de forma.
La parte de SDF, textura, fondo y escaneo de este experimento se puede reutilizar tal cual.

## Licencias (con cautela, no es asesoría legal)

Se leyeron las tablas `OS/2` y `name` de los cuatro TTF instalados:

- **fsType = 0x0008** (*Editable embedding*) en Inkfree.ttf, segoepr.ttf, segoesc.ttf y mvboli.ttf.
  Ese permiso deja **incrustar** la fuente en un documento (por ejemplo, un subconjunto dentro de un
  PDF) y editarlo. **No es** un permiso para redistribuir el archivo de la fuente.
- La descripción de licencia (nameID 13) dice: *"Microsoft supplied font. You may use this font to
  create, display, and print content as permitted by the license terms … of the Microsoft product …
  You may only (i) embed this font in content as permitted by the embedding restrictions …; and (ii)
  temporarily download this font to a printer … Any other use is prohibited."*
- Los copyright son de Ascender (Ink Free), Monotype (Segoe Print) y Microsoft (Segoe Script y MV
  Boli). "Segoe" es una marca registrada.

**Consecuencias para una web app en Next.js:**

- Servir el `.ttf`/`.woff2` al navegador para dibujar el folio del lado del cliente (pdf-lib o
  canvas) es **redistribución**. Según el texto anterior, no parece permitido.
- Usarla del lado del servidor tampoco es práctico. El servidor de despliegue (Linux o Vercel) no
  tiene esas fuentes, y copiarlas allí también sería redistribuirlas.
- Pre-rasterizar los dígitos y empaquetar las imágenes o los contornos es una zona gris: podría
  considerarse una obra derivada de la fuente. No lo recomiendo sin revisión legal.
- **Alternativa:** usar fuentes manuscritas con licencia **SIL OFL** (como las de Google Fonts), que
  permiten incrustarlas y redistribuirlas en apps. Candidatas a evaluar: Caveat, Kalam, Patrick Hand,
  Indie Flower, Nanum Pen Script. **No se descargaron ni se verificaron en este experimento**; hay que
  confirmar la licencia de cada una en su repositorio. Con ellas el método de `generar.py` aplica igual.

## Hallazgos adicionales

- **La SDF como representación central funciona muy bien.** Separa la *forma* (que se deforma con el
  campo de ruido) del *grosor* (un offset) y del *antialiasing* (un umbral suave). Se recomienda para
  cualquier enfoque, incluido el de trazos procedurales: se dibujan las curvas como SDF y se aplica el
  mismo pipeline.
- **Medir antes de corregir.** La variación de ancho de Ink Free es de solo ±10 % en la cresta. Lo
  que la delata son los remates, no el ancho del trazo.
- **Fondo y escáner.** El paso por escáner (desenfoque, grano y JPEG), aplicado también sobre la
  tinta, integra mucho mejor el folio que componerlo sobre un fondo ya escaneado: la tinta deja de
  verse "pegada".
- **Centrado.** Cada fuente tiene métricas muy distintas (la *bearing* superior de Segoe Print es
  enorme). Para cualquier implementación, el folio debe centrarse por la caja real de la tinta.
- **Rendimiento.** El script completo tarda unos 70 s, es decir, cerca de 1 s por folio con trucos
  en Python con NumPy/SciPy a 4× (incluye las transformadas de distancia y `map_coordinates`). En el navegador habría que precalcular la SDF de
  cada glifo una sola vez y deformar en una resolución menor (o en WebGL), o bien prerenderizar los
  folios en un worker.
- **Legibilidad ante todo.** Cualquier truco debe validarse con OCR o revisión humana. MV Boli
  demostró que una fuente "manuscrita" puede volver **ambiguo el número del folio**, y en un
  expediente eso es más grave que el realismo.
