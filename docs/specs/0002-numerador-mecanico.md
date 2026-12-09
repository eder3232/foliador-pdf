# 0002 — Estilo "Numerador mecánico"

- Estado: implementada (2026-12-09)

## Problema

El usuario quiere que el folio parezca puesto con un numerador de ruedas de oficina: el mismo aparato en todo el expediente, tinta que se gasta y se recarga, dígitos algo desalineados. El laboratorio (`laboratorio/01-numerador-mecanico/`, 7/10 sobre papel escaneado) lo aprobó; esta spec lo lleva a la app.

## Comportamiento

1. En "Tipo de folio" se habilita **Numerador mecánico**.
2. Al elegirlo cambian las opciones visibles:
   - **Tinta:** violeta (por defecto), azul, negro.
   - **Desgaste del numerador:** deslizador de 0 ("como nuevo": sellos nítidos y parejos) a 100 ("muy gastado": la demostración del laboratorio), 50 por defecto ("uso normal", más suave que el laboratorio). Cambio pedido por el usuario al revisar la primera versión, que tenía tres niveles fijos: los efectos se interpolan entre perfiles de referencia (0, 25, 50 y 100).
   - **Altura de los dígitos:** 3–6 mm (por defecto 4 mm).
   - Se mantienen la esquina, la distancia a los bordes, el giro, la variación y el número inicial y el sentido.
   - Se ocultan la fuente, el color, la opacidad, el contenido (números o letras), los dígitos y el prefijo: el numerador imprime **6 ruedas, solo números, con ceros a la izquierda** (`000127`).
3. Al cambiar a este estilo, la variación toma valores realistas (±0,3 cm horizontal, ±0,2 cm vertical, ±2°), que el usuario puede ajustar. Al volver a digital, la variación vuelve a cero.
4. La vista previa muestra el sello exacto que tendrá esa página en el PDF.
5. Si un folio pasara de 999 999, no se puede foliar y se explica por qué.

## Diseño

### Tres niveles de azar (del laboratorio)

| Nivel     | Qué fija                                                                                    | Cómo se calcula para la página _i_                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Máquina   | Forma y desgaste de cada tipo (rueda × dígito), desalineación y altura de cada rueda        | Una vez por documento desde la semilla; en caché en el worker                                                                               |
| Documento | Deriva lenta de posición y giro (AR(1)), nivel de tinta (ciclos de recarga de 8–15 páginas) | Recorriendo la cadena de números hasta _i_: solo aritmética, sin dibujar, así la vista previa de la página 250 no dibuja las 249 anteriores |
| Impresión | Presión, moteado, huecos, doble golpe                                                       | Generador propio de la página (`azarDe(semilla, etiqueta, i)`)                                                                              |

La deriva del documento reemplaza la variación independiente del estilo digital: el desplazamiento de cada página es correlacionado con el de la anterior y queda acotado a ± el máximo configurado. `colocarFolio` recibe el desplazamiento normalizado del estilo en lugar de sortearlo él mismo.

### Motor (núcleo puro, `src/lib/folio/styles/mecanico/`)

Port de `generar.py` a TypeScript sin dependencias: glifos propios (polilíneas), value noise, desenfoque gaussiano separable, transformada de distancia (Felzenszwalb), rotación bilineal, saturación de densidad y conversión a alfa con Beer-Lambert. Devuelve una **máscara de alfa** en escala de grises a 300 ppp y su tamaño en puntos. Los efectos de papel y escaneo del laboratorio **no** se portan: el papel es el propio PDF.

### Salida en el PDF

Imagen por página: base de color plano de la tinta con la máscara como `/SMask`, dibujada con `ExtGState /BM /Multiply` (la tinta deja ver el contenido de la página). El giro se aplica con la matriz de dibujo, no en el raster. La misma rotación de página que en el estilo digital (`pageGeometry`).

**Medido y decidido en el ADR 0004:** máscara a 4 bits sin predictor (≈ 3 KB por página, +1,5 MB en 500 páginas), base del mismo tamaño que la máscara y sin escalones visibles en pdf.js ni en el visor de Chrome. El número va además como **texto invisible** sobre los dígitos: el folio se puede buscar en el PDF y los tests pueden leerlo.

### Rendimiento

Objetivo: **300 páginas en menos de 30 s** en un solo worker y la vista previa de una página en menos de 300 ms. Las texturas de máquina se calculan una vez; por página solo el ruido y la composición, a 3× de sobremuestreo. Medido: unos 25–30 ms por sello; 300 páginas en 8,7 s en Chrome sin trabar la interfaz (59 fps). No hace falta repartir entre workers.

### Configuración

`folioConfigSchema` agrega `estilo: "mecanico"`, `tinta`, `desgaste` y `alturaDigitoMm`. El estampador comprueba antes de empezar que todos los folios entren en las 6 ruedas; si no, la vista previa y el proceso muestran el motivo (no hace falta una guarda en la máquina: el error del worker ya lleva a `errorProceso`).

## Criterios de aceptación

- [x] En `geometria.pdf` (todas las rotaciones y recortes) y en las 4 esquinas, el sello queda en la esquina elegida de la página como se ve, a la distancia pedida (±1 pt sin variación) y derecho.
- [x] Cada página lleva el número correcto de 6 dígitos, en ambos sentidos (se comprueba en `geometria.pdf`; la numeración de 300 páginas ya la cubre el estilo digital con la misma función).
- [x] Misma semilla ⇒ PDF idéntico byte a byte; "Otra variación" cambia el aspecto.
- [x] La vista previa de cada página es idéntica a la del PDF final.
- [x] El sello de páginas seguidas se ve hecho por la misma máquina: la desalineación de cada rueda es igual en todas las páginas y la tinta se aclara y se recarga en ciclos.
- [x] 500 páginas agregan menos de 2 MB al PDF.
- [x] 300 páginas se procesan en menos de 30 s sin congelar la interfaz.
- [x] El sello se ve bien en pdf.js y en el visor de PDF de Chrome (revisado por el usuario).
- [x] Un folio mayor que 999 999 no se procesa y se explica el motivo.
- [x] `pnpm check` en verde y en menos de 30 s.

## Tests

| Test                                              | Nivel                                                                                                                                                                  | Criterios                                                                               |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `tests/fidelidad/mecanico.test.ts`                | Fidelidad: estampa los fixtures y relee con pdf.js la matriz de cada imagen y su tamaño                                                                                | Posición en rotaciones y esquinas, peso por página, determinismo, vista previa = salida |
| `src/lib/folio/styles/mecanico/documento.test.ts` | Propiedades: la tinta queda en [0,40; 1] y solo baja entre recargas, los ciclos duran 8–15 páginas, la deriva respeta ± el máximo y cambia poco entre páginas seguidas | Misma máquina                                                                           |
| `tests/fidelidad/mecanico.test.ts` (además)       | Número leído del texto invisible; folio > 999 999 rechazado con el motivo                                                                                              | Número correcto, folio fuera de rango                                                   |
| `e2e/foliar.spec.ts`                              | Elegir el numerador en la interfaz, foliar, descargar y releer                                                                                                         | Flujo completo                                                                          |

La legibilidad y el realismo no se prueban con código: se revisan a ojo (criterio de revisión visual).

## Fuera de alcance

"N°" y marco de la base (el laboratorio los deja apagados), efectos de papel y escaneo, aviso sobre PDF nacido digital (spec 0004), cantidad de ruedas configurable.
