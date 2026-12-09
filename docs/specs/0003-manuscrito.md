# 0003 — Estilo "Manuscrito" (lapicero, trazos procedurales)

- Estado: implementada (2026-12-09)

## Problema

El usuario quiere que el folio parezca escrito a mano con lapicero azul: la misma persona en todo el expediente, con su forma de hacer cada número, sin parecer una fuente. El laboratorio (`laboratorio/03-esqueletos-procedurales/`, 7/10 a tamaño real) lo aprobó como manuscrito por defecto. La letra del propio usuario queda para la v1.1.

## Comportamiento

1. En "Tipo de folio" se habilita **Manuscrito**.
2. Opciones propias:
   - **Persona:** quién escribe. Se sortea al elegir el estilo y con el botón **"Otra persona"**, y queda guardada en la configuración (no depende de la semilla de la variación). Cada persona tiene su inclinación, su tamaño, su forma de cada número (el 1 con gancho largo o corto, el 4 abierto o cerrado, el 7 cruzado o no…), su presión y su lapicero.
   - **Cuidado de la letra:** deslizador de 0 ("muy prolija": números parejos y claros) a 100 ("apurada": más inclinación, tamaño desparejo, cifras que casi se tocan, más saltos de tinta). 40 por defecto.
   - **Tinta:** azul de lapicero (por defecto), negro, rojo.
   - **Altura de los números:** 4–9 mm (por defecto 6 mm).
   - Se mantienen la esquina, la distancia a los bordes, el giro, la variación, el número inicial y el sentido.
   - Se ocultan la fuente, el color, la opacidad, el contenido y el prefijo. **Solo números, sin ceros a la izquierda** (`127`).
3. Al elegir este estilo, la variación toma valores realistas (±0,4 cm horizontal, ±0,3 cm vertical, ±3°), igual que en el numerador.
4. A lo largo del documento la letra se cansa un poco: hacia el final gana algo de inclinación y velocidad y pierde tamaño (sutil, como en el laboratorio).
5. La vista previa muestra exactamente el folio que tendrá esa página.

## Diseño

### Motor (núcleo puro, `src/lib/folio/styles/manuscrito/`)

Port de `generar.py` del laboratorio 03, sin dependencias:

| Pieza      | Qué hace                                                                                                                                                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Esqueletos | Cada dígito como trazos de Catmull-Rom centrípeta en orden real de escritura, con sus alófonos (0 abierto/cerrado, 1 gancho largo/corto, 2 con esquina/redondo, 3 curvo/techo plano, 4 abierto/cerrado, 7 simple/cruzado/con pico, 9 con/sin esquina) |
| Persona    | Perfil fijo (desde la semilla de la persona): inclinación, altura, ancho, espaciado, presión, velocidad, lapicero, alófonos preferidos (86–96 % de consistencia según el cuidado) y una deformación propia de cada dígito                             |
| Instancia  | Afín al azar + campo suave + ruido correlacionado a lo largo del trazo; espaciado visual por franjas (no por cajas); deriva por cansancio según página/total                                                                                          |
| Cinemática | Remuestreo por longitud de arco, velocidad de mínimo-jerk con ley de potencia 2/3, presión con rampas de apoyo y despegue, rabito de salida ocasional                                                                                                 |
| Lapicero   | Ancho y densidad según presión y velocidad, gota inicial o arranque seco, saltos de tinta laterales, estrías y grano; los cruces suman tinta (Beer-Lambert)                                                                                           |
| Raster     | Distancia directa a los segmentos de cada trozo (sin EDT), a 3× de sobremuestreo, reducido a 300 ppp                                                                                                                                                  |

**Legibilidad:** la bandera del 1 nunca queda más plana que 35° en la hoja (medido después de todas las rotaciones); más plana se lee como un 7.

El "cuidado de la letra" escala la variación por instancia, la probabilidad de cifras pegadas, la velocidad (y con ella los saltos de tinta) y la deriva, igual que el desgaste escala el numerador.

### Salida en el PDF: raster, la misma que el numerador

**Decisión (confirmada por el usuario, registrada como ampliación del ADR 0004):** el ADR de arquitectura y el laboratorio 06 proponían vector (un contorno por trazo). Se usa **raster con la emisión del numerador** (máscara de alfa de 4 bits + color plano + Multiply + número invisible, ADR 0004):

- Conserva la textura (grano, estrías, saltos laterales, cruces más oscuros) que el vector pierde al ampliar.
- Una sola vía de emisión para los dos estilos simulados: `selloMecanico.ts` pasa a ser `selloRaster.ts`.
- Peso medido: unos 2,4 KB por página (≈ 1,2 MB en 500 páginas).
- Contra: al ampliar mucho se ve el pixel de 300 ppp, como en un escaneo.

El color se aplica plano con la luminancia de Beer-Lambert (como en el numerador); se pierde el leve paso a celeste de los tramos rápidos que tenía el laboratorio por canal.

### Posición

La caja que usa `colocarFolio` es la de la tinta real de ese folio (cambia con la cantidad de cifras y con cada instancia), así en las esquinas derechas el número queda alineado a la derecha como lo escribiría una persona. El giro y el desplazamiento usan la deriva correlacionada del numerador (lenta entre páginas).

### Configuración

`folioConfigSchema` agrega `estilo: "manuscrito"`, `persona` (semilla de la persona, entero), `cuidado` (0–100), `tintaLapicero` y `alturaManuscritoMm`. "Otra persona" cambia `persona`; "Otra variación" sigue cambiando solo la semilla de la variación.

## Criterios de aceptación

- [x] En `geometria.pdf` y en las 4 esquinas, la caja de tinta del folio queda a la distancia pedida de los bordes de la página como se ve (±1 pt sin variación) y derecha.
- [x] Cada página lleva su número sin ceros a la izquierda, en ambos sentidos (leído del texto invisible).
- [x] Misma semilla y persona ⇒ PDF idéntico byte a byte; "Otra persona" cambia la letra; "Otra variación" cambia la posición sin cambiar la persona.
- [x] La vista previa de cada página es idéntica a la del PDF final.
- [x] La misma persona hace el mismo alófono de cada dígito en al menos el 85 % de sus apariciones.
- [x] 500 páginas agregan menos de 2 MB.
- [x] 300 páginas se procesan en menos de 30 s sin congelar la interfaz (5,6 s en Chrome).
- [x] Revisión visual del usuario: hojas de 24 folios seguidos de tres personas, con "cuidado" 0, 40 y 100.
- [x] `pnpm check` en verde y en menos de 30 s.

## Tests

| Test                                              | Nivel                                                                                                 | Criterios                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------- |
| `tests/fidelidad/manuscrito.test.ts`              | Fidelidad con pdf.js: matriz de la imagen, texto invisible, determinismo, vista previa = salida, peso | Posición, número, semilla, peso |
| `src/lib/folio/styles/manuscrito/persona.test.ts` | Propiedades: consistencia de alófonos por persona (la alineación de la caja la cubre la fidelidad)    | Misma persona                   |
| `e2e/foliar.spec.ts`                              | Elegir manuscrito, foliar, descargar y releer                                                         | Flujo completo                  |

## Fuera de alcance

La letra del usuario (v1.1), ligaduras entre cifras, eventos raros (cifra repasada o corregida), simulación de escaneo, aviso sobre PDF nacido digital (spec 0004).
