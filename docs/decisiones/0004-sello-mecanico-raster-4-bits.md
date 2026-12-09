# 0004 — Sello mecánico: una imagen por página con máscara de 4 bits

- Fecha: 2026-12-09
- Estado: aceptada

## Contexto

El numerador mecánico (spec 0002) es un raster: lo que lo hace creíble son el moteado, los huecos y el borde áspero, y eso no se puede dibujar con vectores. Cada página lleva un sello distinto. El requisito no funcional limita el aumento a menos de 2 MB por cada 500 páginas.

## Medición

Se estamparon las 300 páginas de `largo-300.pdf` con desgaste normal y la máscara de 212 × 76 px a 300 ppp en cuatro formatos. Los valores para 500 páginas son extrapolados.

| Máscara                  | KB por página | 500 páginas |
| ------------------------ | ------------- | ----------- |
| 8 bits                   | 6,9           | +3,4 MB     |
| 8 bits, predictor PNG Up | 6,6           | +3,2 MB     |
| **4 bits**               | **3,1**       | **+1,5 MB** |
| 4 bits, predictor PNG Up | 3,2           | +1,6 MB     |

Estampar las 300 páginas tardó unos 7 s en Node con un solo hilo (unos 23 ms por sello) y guardar el PDF 0,7 s.

Revisión visual: se compararon los PDF de 8 y 4 bits en el visor de Chrome (PDFium) a 400 % y 500 %, y en pdf.js. No se ven escalones. El ruido propio de la tinta disimula los 16 niveles.

## Decisión

- **Una imagen por página:** base de color plano de la tinta, del mismo tamaño que la máscara. Como es constante, Flate la deja en unos pocos bytes y se evita depender de que el visor escale una `/SMask` de otra resolución.
- La máscara de alfa a **4 bits, Flate, sin predictor**, como `/SMask`. El predictor no ayuda: el ruido de la tinta no se parece entre filas.
- Se pinta con un `ExtGState /BM /Multiply` compartido: la tinta deja ver lo que hay debajo.
- El giro va en la matriz de dibujo, no en el raster.
- El número va también como **texto invisible** (modo de render 3) sobre los dígitos. El folio se puede buscar y seleccionar, igual que en un escaneo con OCR, y los tests pueden leerlo.
- Se descarta compartir glifos entre páginas: ahorraría alrededor de 1 MB en 500 páginas a cambio de texturas repetidas y más código.

## Consecuencias

- Unos 3 KB por página.
- Si un visor mostrara escalones, se vuelve a 8 bits y se reduce el tamaño de otra forma (glifos compartidos para las ruedas de la izquierda).
- 300 páginas tardan unos 7–10 s en un worker. Por debajo del objetivo de 30 s, así que no se reparte entre varios workers.

## Ampliación (2026-12-09): el manuscrito usa la misma emisión

La arquitectura proponía para el manuscrito un contorno vectorial por trazo. Al aprobar la spec 0003, el usuario eligió el raster con esta misma emisión:

- El vector pierde la textura del lapicero (grano, estrías, saltos laterales de tinta, cruces más oscuros), y esa textura es lo que lo hace pasar por real.
- Hay una sola vía de emisión para los dos estilos simulados: `src/lib/pdf/selloRaster.ts` (`crearEmisorTinta`).
- Medido en `largo-300.pdf`: unos **2,4 KB por página** (≈ 1,2 MB en 500 páginas). 300 páginas tardan unos 5 s en Node y 5,6 s en Chrome.
- Contra: al ampliar mucho se ve el pixel de 300 ppp, como en un escaneo. El color es plano: se pierde el leve paso a celeste de los tramos rápidos que tenía el laboratorio.
