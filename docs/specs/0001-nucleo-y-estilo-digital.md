# 0001 — Núcleo de posición y estilo digital

- Estado: implementada (2026-12-09)

## Problema

Es el primer corte usable de la v1: cargar un PDF, ver el folio en la vista previa, procesar y descargar el PDF foliado con el estilo digital. Además construye la base común de los tres estilos (geometría de página, posición, numeración, azar con semilla, estampado, worker y máquina de estados), así que los estilos mecánico y manuscrito (specs 0002 y 0003) solo tendrán que aportar su dibujo.

Corrige los bugs de coordenadas de `foliador-vite`: eje Y, páginas rotadas, CropBox, folio fuera de la hoja y variación que solo usaba la mitad del rango.

## Comportamiento

1. El usuario suelta un PDF o lo elige con el botón. Todo pasa en el navegador.
2. Ve la página 1 con el folio puesto, tal como saldrá. Puede navegar páginas y hacer zoom.
3. Ajusta las opciones y la vista previa se actualiza sola:
   - **Posición:** esquina (sup./inf. × izq./der.), distancia a los bordes en cm (por defecto 3 cm al borde lateral y 2 cm al superior o inferior) y rotación.
   - **Variación (para que no se vea idéntico en cada hoja):** desplazamiento máximo X/Y en cm y rotación máxima en grados; cada página toma un valor al azar dentro de ±ese máximo. "Regenerar" cambia el azar.
   - **Apariencia:** color, opacidad (0–100 %), tamaño (pt) y fuente (Helvetica, Helvetica negrita, Courier negrita).
   - **Numeración:** número inicial, sentido (ascendente o descendente: la última página lleva el 1), ceros a la izquierda (cantidad de dígitos) y contenido (número, letras, o ambos en dos líneas centradas entre sí). Prefijo opcional (p. ej. "Folio ").
4. "Procesar" folia todas las páginas en segundo plano con una barra de progreso real; se puede cancelar.
5. "Descargar" guarda `<nombre>-foliado.pdf`.

El selector de estilo muestra "Numerador mecánico" y "Manuscrito" como próximamente.

## Diseño

### La vista previa es la página de salida (ADR 0003)

El worker estampa solo la página visible con la misma función `stamp()` que el proceso completo y pdf.js la dibuja. No existe un segundo dibujador para la vista previa.

### Módulos

| Archivo                                           | Responsabilidad                                                                                                                                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/folio/config.ts`                         | Esquema zod, tipos y valores por defecto. Color `#rrggbb`; prefijo limitado a caracteres que las fuentes estándar pueden dibujar.                                                               |
| `src/lib/folio/numbering.ts`                      | `folioDePagina(indice, total, inicio, sentido)` y formato con ceros.                                                                                                                            |
| `src/lib/folio/numeroALetras.ts`                  | Número → texto en español, mayúsculas con tildes, 0 a 999 999 999. Algorítmico.                                                                                                                 |
| `src/lib/folio/random.ts`                         | PRNG con semilla (mulberry32) y semilla por página (`hash(semilla, indice)`).                                                                                                                   |
| `src/lib/folio/pageGeometry.ts`                   | `{mediaBox, cropBox, rotate}` → caja visible (CropBox ∩ MediaBox), ancho y alto visibles, transformación visible → usuario. Normaliza `/Rotate` negativo.                                       |
| `src/lib/folio/layout.ts`                         | Config + geometría + medidas del folio + azar de la página → punto y rotación del folio en coordenadas visibles. Alinea a la derecha en esquinas derechas; mantiene el folio dentro de la hoja. |
| `src/lib/folio/styles/digital.ts`                 | Líneas de texto del folio y su caja, recibiendo una función que mide texto (la da `stamp`, desde pdf-lib).                                                                                      |
| `src/lib/pdf/stamp.ts`                            | Estampa con `@cantoo/pdf-lib`: fuente estándar y estado gráfico de opacidad compartidos, rotación de página compensada.                                                                         |
| `src/lib/pdf/worker.ts`, `src/lib/pdf/cliente.ts` | Web Worker y su cliente tipado: `cargar`, `previsualizar`, `procesar` (con progreso), `cancelar`.                                                                                               |
| `src/machine/foliador.ts`                         | Máquina XState (abajo).                                                                                                                                                                         |
| `src/components/foliador/*`                       | Zona de carga, panel de opciones, visor (pdf.js directo, sin SSR), barra de acciones. shadcn/ui.                                                                                                |

### Máquina de estados

Región `archivo`:

```
sinArchivo ──ARCHIVO.CARGAR──► cargando ──ok──► listo ──PROCESAR──► procesando ──ok──► terminado
                                  │                ▲                    │  ▲
                                  └──error──► errorCarga                │  └ PROGRESO
                                                   └────CANCELAR────────┤
                                                                        └──error──► errorProceso
```

- `ARCHIVO.CARGAR` funciona en cualquier estado y reinicia todo.
- `CONFIG.CAMBIAR` (parcial, validado con zod) y `REGENERAR` (nueva semilla) se aceptan con archivo cargado; desde `terminado` vuelven a `listo` porque el resultado deja de valer.
- Región paralela `vistaPrevia`: con archivo cargado, cada cambio de página, config o semilla reinicia un actor invocado que pide la página estampada al worker (con una espera corta para agrupar cambios seguidos). Al reiniciarse, el pedido anterior se descarta.

## Criterios de aceptación

- [x] En cada página de `geometria.pdf` (rotación 0, 90, 180, 270 y −90; rotación heredada; CropBox desplazado o mayor que el MediaBox; origen negativo) y en las 4 esquinas, el folio queda en la esquina elegida de la página como se ve, a 3 cm / 2 cm de los bordes visibles (±1 pt), y se lee derecho.
- [x] El folio no se sale de la hoja aunque esté girado, tenga variación o márgenes mínimos, y en esquinas derechas queda alineado a la derecha según su ancho real. Si es más grande que la hoja (p. ej. cientos de millones en letras a 12 pt), se centra.
- [x] En `largo-300.pdf` hay 300 folios en el orden correcto para ambos sentidos, con los ceros configurados.
- [x] Opacidad 0 % no se ve y 100 % es opaca; un color inválido no se aplica y no rompe el proceso.
- [x] La vista previa de cualquier página coincide con la página del PDF final (mismas coordenadas del folio, ±0,5 pt).
- [x] Misma semilla ⇒ mismo resultado; "Regenerar" cambia la variación.
- [x] 300 páginas se procesan sin congelar la interfaz, con progreso real (abriendo → foliando página X de N → guardando; pdf-lib no informa avance al guardar); cancelar vuelve a `listo`, también durante el guardado.
- [x] Un PDF cifrado con restricciones (sin contraseña de apertura) se folia y se abre sin errores.
- [x] Ningún camino de la máquina queda atascado en `cargando` o `procesando`.
- [x] `pnpm check` en verde y en menos de 30 s.

## Tests

| Test                                  | Nivel                                                                                                                        | Criterios que cubre                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `tests/fidelidad/digital.test.ts`     | Fidelidad: estampa los fixtures con varias configuraciones y relee con pdf.js (build legacy en Node), que mide por su cuenta | Esquinas y rotaciones, dentro de la hoja, orden en ambos sentidos y ceros, opacidad, semilla, cifrado, vista previa = salida |
| `src/lib/folio/numeroALetras.test.ts` | Propiedades + anclas (0, 1, 16, 21, 100, 101, 1000, 1 000 000)                                                               | Letras correctas en todo el rango (la tabla anterior acababa en 1300)                                                        |
| `src/lib/folio/layout.test.ts`        | Propiedades: para toda geometría y config válidas el folio queda dentro de la hoja visible                                   | Dentro de la hoja                                                                                                            |
| `src/machine/foliador.test.ts`        | Modelo: secuencias de eventos al azar con workers simulados                                                                  | Sin caminos atascados; cancelar; sin workers abiertos                                                                        |
| `e2e/foliar.spec.ts`                  | Playwright: cargar, procesar, descargar y releer                                                                             | Flujo completo, interfaz no congelada                                                                                        |

La numeración no tiene test propio: el de fidelidad ya comprueba las 300 páginas en ambos sentidos. El color inválido lo impide el esquema zod (sin test propio: lo garantiza la validación en el único punto de entrada).

## Fuera de alcance

Numerador mecánico (spec 0002), manuscrito procedural (0003), plantillas en `localStorage` y avisos sobre PDF nativo digital y foliación física (0004), letra propia (v1.1), varios PDF y rango de páginas (v1.2).
