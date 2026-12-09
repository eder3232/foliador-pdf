# Experimento 05: captura de la letra propia + síntesis de folios con bolígrafo azul

Prototipo autónomo (HTML + JS sin dependencias). La persona escribe cada dígito del 0 al 9 cinco veces, en el navegador, con mouse, lápiz o dedo. Con esas muestras, el prototipo genera folios ("127", "128", …) que parecen escritos a mano con un lapicero azul. Nunca salen dos folios iguales y la letra deriva poco a poco de una página a otra.

## 1. Cómo probarlo

```bash
cd D:\programming\projects2026\nextjs\pdf-utilities\foliador-nextjs\laboratorio\05-captura-propia

# Opción A: abrir el archivo directamente (funciona por file://)
start index.html

# Opción B: servidor estático
python -m http.server 8000
#   → http://localhost:8000

# Opción C: capturar desde el CELULAR (misma red Wi-Fi)
python -m http.server 8000 --bind 0.0.0.0
#   → en el celular: http://IP-DE-LA-PC:8000  (ipconfig para ver la IP)
#   → "Modo guiado" → escribir las 50 muestras → pestaña Perfil → "Copiar JSON"
#   → enviárselo a uno mismo (WhatsApp o correo) → en la PC: Perfil → pegar → "Importar texto"
```

Parámetros de URL para pruebas:

| URL | Qué hace |
|---|---|
| `index.html?demo=1` | Carga el perfil de demostración en memoria (no reemplaza el perfil guardado) y abre Resultados |
| `?demo=1&vista=captura` | Rejilla de captura con las muestras demo |
| `?demo=1&vista=lupa` | Solo las lupas (folios a unos 17 px/mm) |
| `?demo=mouse` | Demo que imita una captura con mouse (sirve para evaluar la mitigación) |
| `&retemp=0` | Desactiva el suavizado y re-temporizado del mouse |
| `&semilla=42` | Semilla fija (resultados reproducibles) |
| `&papel=blanco` | Papel blanco en lugar de escaneado |
| `&guiado=1` | Abre el modo guiado al cargar |

Capturas con Chrome headless (así se generaron las de `salida/`):

```bash
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless --hide-scrollbars \
  --screenshot=salida/resultado-demo.png --window-size=1400,1600 --virtual-time-budget=8000 \
  "file:///D:/programming/projects2026/nextjs/pdf-utilities/foliador-nextjs/laboratorio/05-captura-propia/index.html?demo=1&semilla=42"
```

Archivos:

| Archivo | Contenido |
|---|---|
| `index.html`, `estilos.css` | Página e interfaz (en español) |
| `app.js` | Interfaz: `LienzoCaptura` (Pointer Events), modo guiado, resultados, lupas, exportar e importar, PNG de 600 ppp |
| `perfil.js` | Modelo del perfil, formato JSON compacto, localStorage y estadísticas |
| `demo.js` | Perfil sintético: esqueletos de dígitos con Catmull-Rom y tiempos según la ley de potencia 2/3 |
| `sintesis.js` | Elección de muestras, deformación correlacionada, deriva entre páginas y re-temporizado del mouse |
| `boligrafo.js` | Simulación del bolígrafo: contorno de ancho variable, densidad, saltos, gota, afinamiento, grano y modo `multiply` |
| `papel.js` | Esquina de página: papel escaneado o blanco y bloques de texto |
| `util.js` | PRNG con semilla, ruido de valor y utilidades geométricas |
| `salida/` | `captura.png`, `resultado-demo.png`, más `lupa-demo.png`, `guiado-celular.png`, `captura-vacia.png`, `resultado-demo-blanco.png`, `mouse-sin-mitigar.png` y `mouse-mitigado.png` |

`util`, `perfil`, `demo` y `sintesis` no tocan el DOM, así que también se cargan en Node para pruebas.

## 2. Método

### 2.1 Captura

- Hay 50 recuadros (10 dígitos × 5 muestras). Cada uno tiene una guía superior punteada y una línea base continua. Debajo de cada recuadro hay botones para **deshacer** el último trazo y **borrar** la muestra.
- Se usan **Pointer Events** con `setPointerCapture` y `touch-action: none`. Con `getCoalescedEvents()` se leen todos los puntos del digitalizador entre dos cuadros de pantalla (un lápiz da 120 a 240 Hz).
- Por cada punto se guarda `x`, `y`, `t` (el `timeStamp` real en ms) y `p`. La presión `p` se toma solo si `pointerType === 'pen'`; en los demás casos se guarda -1.
- **Rechazo de palma:** una vez detectado un lápiz, se ignoran los toques del dedo (se puede desactivar).
- **Modo guiado:** un lienzo grande a pantalla casi completa recorre las 50 ranuras y avanza solo tras 1,2 s sin escribir. Está pensado para el celular.
- Las coordenadas se normalizan a **unidades de guía**: 1 es la distancia entre la línea base y la guía superior. Así no importa el tamaño del recuadro ni el de la pantalla.
- Se probó con eventos reales vía CDP (`Input.dispatchMouseEvent`), tanto con mouse como con `pointerType: 'pen'` y presión. Las muestras se guardan, la presión se registra y la vista previa se dibuja con tinta.

### 2.2 Síntesis (`sintesis.js`)

1. **Normalización:** cada muestra se escala por la *altura mediana* de los dígitos del perfil. Así, "altura 5 mm" significa 5 mm de dígito real aunque la persona haya escrito más grande o más chico que la guía. Se respeta la línea base real de cada muestra, limitada a ±12 %.
2. **Elección:** para cada dígito se elige una muestra real. No se repite la que ocupó la misma posición (unidades, decenas…) en el folio anterior, ni la que ya se usó dentro del mismo folio (por ejemplo, en "111").
3. **Deformación suave y correlacionada:**
   - un campo senoidal de baja frecuencia común a todo el número;
   - otro más pequeño propio de cada dígito;
   - escala (±3,5 %), rotación (±1,5°), inclinación (±0,03) y desplazamiento de línea base (±3 %) por dígito;
   - espaciado entre dígitos con ±25 % de ruido;
   - rotación e inclinación globales del número.
4. **Deriva entre páginas:** un proceso de Ornstein-Uhlenbeck con ρ = 0,93 actúa sobre tamaño, rotación, inclinación, posición x/y, velocidad, flujo de tinta, grosor, espaciado y color. Los folios vecinos se parecen más entre sí que los lejanos, como cuando se folia un expediente de corrido.
5. **Tiempo real conservado:** cada punto mantiene su `t`, dividido por un factor de velocidad por folio. El bolígrafo usa ese tiempo para decidir grosor, opacidad y saltos.
6. **Nunca idénticos:** todos los parámetros son continuos y salen de la semilla combinada con el número de folio. Es reproducible con la misma semilla e irrepetible entre folios.

### 2.3 Bolígrafo (`boligrafo.js`)

Para cada trazo:

1. Se eliminan duplicados, se remuestrea a paso constante de arco (unas ancho/6) y se suaviza según el dispositivo: σ = 0,6 % de la altura con lápiz, 1,2 % con dedo y 2,2 % con mouse.
2. **Velocidad real** en *alturas de dígito por segundo* (invariante a la escala), en una ventana de ±0,25 mm.
3. **Presión efectiva:** la presión real del lápiz, normalizada por la mediana del perfil, se mezcla al 60/40 con una presión simulada por velocidad (rápido = menos presión). Sin lápiz se usa solo la simulada.
4. **Ancho** = W·(0,8 + 0,2·f), con W de 0,42 mm por defecto (regulable de 0,30 a 0,60). La **densidad de tinta** baja con la velocidad. Donde el bolígrafo casi se detiene, la tinta se acumula (ancho +6 %, densidad máxima).
5. **Fluctuación lenta del flujo** de tinta a lo largo del trazo.
6. **Saltos de tinta** como un proceso de Poisson cuya tasa crece por encima de unas 8 alturas/s. Hay dos tipos, ambos con envolvente senoidal (aparecen y desaparecen gradualmente):
   - *estrías*: una línea clara a lo largo del trazo, levemente descentrada (85 %);
   - *saltos* transversales cortos (15 %).
7. **Gota al inicio** (60 % de los trazos) y gotitas en giros bruscos lentos. **Afinamiento final**, más largo si el levantamiento fue rápido, y un arranque levemente más fino.
8. **Render por capas:**
   - *cobertura*: el contorno de ancho variable (lado izquierdo, tapa semicircular, lado derecho y tapa), al estilo perfect-freehand, relleno opaco, más círculos en los giros bruscos para tapar huecos del contorno;
   - *densidad*: la línea central pintada en gris, en tres pasadas (tapas redondas, tapas planas y estrías);
   - *por píxel*: alfa = cobertura × densidad × grano del papel. El grano se fija en coordenadas de página, en mm, y afecta más a los trazos rápidos;
   - color: alrededor de rgb(30,45,140), con una variación leve por folio y algo más oscuro donde hay más tinta;
   - composición con **`multiply`** (los cruces de trazos se oscurecen) y un desenfoque de escáner opcional de unas 0,035 mm.

### 2.4 Vista de resultados

- **Rejilla:** 24 "esquinas de página" consecutivas. Cada una es el ángulo superior derecho de una A4, de 64 × 38 mm a 5 px/mm, con el folio a unos 12 mm del borde derecho.
- **Fondo:**
  - papel escaneado: base #f3f0e8, grano, iluminación irregular, fibras y motas de polvo;
  - o papel blanco;
  - en ambos casos, bloques grises tenues con el final del membrete y párrafos con un margen derecho de 25 mm.
- **Controles:** rango, altura (3 a 10 mm), grosor, espaciado, variación, saltos de tinta, papel y Regenerar.
- **Lupa:** el folio seleccionado y los 3 siguientes a 17,5 px/mm.
- **Descarga:** PNG **transparente a 600 ppp** del folio seleccionado. Es exactamente lo que se estamparía en el PDF.
- **Rendimiento** (Chrome headless): 24 esquinas en unos 180 a 200 ms y 4 lupas en unos 450 ms, sin optimizar.

## 3. ¿Qué tan real luce?

| Caso | Puntaje (1 a 10) | Comentario |
|---|---|---|
| **Datos demo**, rejilla a escala de página | **6,5** | A tamaño real (5 mm) se lee como lapicero azul sobre una hoja escaneada. Lo que delata es la *forma*: los esqueletos demo son demasiado "de manual" y parejos entre dígitos, porque los diseñé yo con 10 a 12 puntos de control cada uno. |
| **Datos demo**, lupa a unos 17 px/mm | **6** | La tinta es creíble (gota inicial, afinamiento, estrías suaves, grano, multiply). El trazo es algo uniforme, más cercano a un roller o gel fino que a un bolígrafo barato, y los bordes están demasiado limpios. |
| **Letra real con lápiz o dedo** (esperado) | **8 a 9** | La forma, la proporción, la inclinación, los arranques y los finales son los de la persona, y la variación entre las 5 muestras es auténtica. Solo queda "sintética" la tinta, que en un escaneo de 200 a 300 dpi apenas se aprecia. |
| **Letra real con mouse** (esperado) | **4 a 6** | La mitigación (suavizado y re-temporizado con la ley de potencia 2/3) arregla el *tiempo* y los dientes de píxel. No arregla la *forma*: con mouse la gente dibuja dígitos torpes, lentos y con codos. |

`salida/mouse-sin-mitigar.png` y `salida/mouse-mitigado.png` comparan el mismo perfil con forma de mouse sin y con mitigación. Sin ella, el trazo sale más grueso, más oscuro y uniforme (todo es "lento"). Con ella, el trazo queda más ligero y suelto.

## 4. Consideraciones de UX

- **Lápiz de tableta (iPad con Apple Pencil, Wacom, Surface):** es la mejor captura. Da presión real, 120 a 240 Hz y la letra natural de la persona. El rechazo de palma ya está implementado.
- **Dedo en el celular:** es muy buena opción y la más accesible, porque casi todos tienen celular.
  - Se escribe más grande que en papel, pero la normalización por altura lo absorbe.
  - El modo guiado, a pantalla grande y con avance automático, permite capturar las 50 muestras en 2 o 3 minutos.
  - La forma con el dedo suele ser más redonda y menos precisa que con un lapicero.
- **Mouse:** es la peor opción. Cómo mitigarlo, en orden de impacto:
  1. **Capturar desde el celular.** En la app Next lo ideal es un botón "Capturar con mi celular" que muestre un **código QR** hacia una ruta `/captura?sesion=XYZ`. El celular sube el JSON (unos 50 a 150 KB) a una ruta de API temporal y la PC lo recibe por polling o SSE. Sin backend sirven el "Copiar JSON" e "Importar texto" que ya trae el prototipo.
  2. Suavizado y re-temporizado automáticos (ya implementados), con un aviso visible.
  3. Pedir trazos más grandes (el modo guiado ayuda) y dejar rehacer fácilmente.
  4. Ofrecer como alternativa el método procedural o el de dataset (experimentos 03 y 04) si la persona no tiene ni celular ni lápiz.
- **Pantalla táctil de laptop:** funciona igual que el dedo (`pointerType` `touch`).
- **Privacidad:** el perfil es casi biométrico, porque es "tu letra". Hoy se guarda **solo en localStorage**; si se sube al servidor, hay que hacerlo con consentimiento explícito. Aunque no son firmas, conviene aclarar en la interfaz que se usa para folios propios.

## 5. Formato y tamaño del perfil JSON

```json
{
  "formato": "foliador-letra/1",
  "creado": "2026-12-09T…", "actualizado": "…", "origen": "usuario",
  "unidades": "x,y: milésimas de la altura de guía (y=0 línea base, negativo hacia arriba); t: ms; p: presión ×1000 o -1",
  "muestras": {
    "0": [ { "tipo": "pen", "trazos": [ [x,y,t,p, x,y,t,p, …], [ … ] ] }, null, … ],
    …,
    "9": [ … 5 muestras … ]
  }
}
```

- Todo se guarda como enteros y en arreglos planos de 4 en 4. Las muestras vacías son `null`.
- **Tamaño medido:**
  - perfil demo (50 muestras, muestreo a 120 Hz, unos 2 650 puntos): **44,5 KB**;
  - con un lápiz real a 240 Hz y eventos coalesced, se estiman **de 80 a 150 KB**;
  - comprimido con gzip, de 20 a 40 KB.
- Cabe de sobra en localStorage (unos 5 MB), en una columna JSON de la base de datos o en un campo de usuario.
- Si hiciera falta reducirlo, se podría simplificar con Douglas-Peucker conservando `t` (y bajar a unos 30 KB). No me pareció necesario.

## 6. Esfuerzo para portar a la app Next/TS

| Pieza | Trabajo | Estimación |
|---|---|---|
| `util`, `perfil`, `sintesis`, `demo` → TS (lógica pura, tipada y testeable con Vitest) | Traducción directa | 0,5 días |
| `boligrafo` → TS, en el cliente con `<canvas>`/`OffscreenCanvas` (opcionalmente en un Web Worker) | Traducción y prueba visual | 0,5 días |
| Componente React `<CapturaLetra/>` (Pointer Events, rejilla, modo guiado, deshacer y borrar) | UI | 1 a 1,5 días |
| Integración con el foliador: por cada página, `generador.folio(n)` → PNG transparente (400 a 600 ppp) → `drawImage` en pdf-lib en la esquina | Integración | 0,5 a 1 día |
| (Opcional) captura desde el celular por QR: ruta de API efímera y polling | Backend ligero | 0,5 a 1 día |
| **Total** | | **unos 3 a 5 días** |

Notas para la integración con el PDF:

- El PNG de un folio de unos 15 × 8 mm a 600 ppp mide alrededor de 350 × 190 px y pesa de 10 a 20 KB. Para 1 000 páginas son de 10 a 20 MB. Bajar a 300 o 400 ppp o usar JPEG no sirve porque se pierde el alfa.
- Una alternativa más liviana es emitir el **contorno vectorial** (`contorno()` ya lo produce) como trayecto PDF relleno con opacidad. Pesa poco y es nítido a cualquier zoom, pero pierde el grano y las estrías.
- Sobre papel claro, `source-over` con alfa y `multiply` se ven casi igual. No hace falta que el PDF soporte modos de mezcla.

## 7. Recomendación

**Adoptar este enfoque como el modo "premium / más realista"** del foliador manuscrito, con **captura preferente desde el celular o con lápiz** y con el **mouse solo como último recurso**, avisándolo. Con letra real es el único método de los evaluables que da forma auténtica de la persona, así que no hay patrón de fuente ni de esqueleto que delate la simulación. El costo es una vez y dura 2 o 3 minutos.

Como *respaldo* conviene combinarlo con un método automático (procedural o de dataset, experimentos 03 y 04) para:

- los usuarios que no quieran capturar su letra;
- completar dígitos faltantes. El prototipo ya lo hace con el perfil demo y muestra un aviso.

## 8. Hallazgos adicionales

- **El espaciado entre dígitos no se captura,** porque cada dígito se escribe suelto. Hoy es un parámetro (0,14 alturas con ruido). La mejora natural es pedir además 5 a 10 **números completos** (por ejemplo "127", "1045", "88") para aprender el espaciado, la alineación de la línea base dentro del número y la inclinación global reales. Con eso el realismo de la composición sube un punto más.
- **Calibración de velocidad:** los umbrales del bolígrafo (densidad que baja desde unas 10 alturas/s y saltos desde unas 8) están fijados para una escritura "típica" (mediana de unas 6 alturas/s, que es la del perfil demo). Con datos reales conviene **normalizar por la velocidad mediana del propio usuario**, guardada en las estadísticas del perfil, para que una persona rápida no salga toda llena de estrías ni una lenta toda empastada.
- **La tinta importa menos que la forma:** a escala de página (5 px/mm, el equivalente a un escaneo de unos 130 dpi) los detalles del bolígrafo casi no se ven. Lo que el ojo juzga es la forma, la proporción y la variación entre folios. Esto refuerza que la captura propia es la palanca principal.
- **Deriva y "nunca idénticos":** la deriva con ρ = 0,93 da series que se sienten de una misma sentada. Para expedientes largos (más de 500 folios) se podrían simular "sesiones" con saltos de tinta, presión y tamaño cada N páginas (otro día u otro lapicero).
- **Chrome headless:** el ancho mínimo efectivo de la ventana es de unos 500 px. Con `--window-size=400` la página se recorta, aunque en un celular real se ve bien.
- **Re-temporizar con la ley de potencia 2/3** funciona bien como mitigación barata. La misma función genera los tiempos del perfil demo y los del mouse, así que es código compartido.
- **Compatibilidad:**
  - `getCoalescedEvents` tiene una alternativa por si no existe;
  - `ctx.filter` (desenfoque de escáner y de los bloques de texto) se ignora en navegadores sin soporte, y solo se pierde ese detalle;
  - la presión solo se usa con `pointerType === 'pen'`, porque la "presión" táctil de Android no es fiable.
