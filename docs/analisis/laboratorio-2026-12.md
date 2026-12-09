# Laboratorio de estilos de folio (2026-12-09)

Seis experimentos en paralelo para decidir cómo simular folios mecánicos y manuscritos. Código e informes completos en `laboratorio/<nn>/` (las imágenes y PDFs generados no se versionan: se regeneran con `python generar.py` o los scripts `.mjs` de cada carpeta). Galería: `laboratorio/index.html` (servir con `python -m http.server` desde `laboratorio/`).

## Resultados

| #   | Método                                                                                                                               | Realismo (autoevaluado y revisado)                    | Decisión                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| 01  | Numerador mecánico: glifos propios, desalineación por rueda, tinta irregular que se agota y recarga, desgaste fijo, presión variable | 7/10 escaneado · 5,5/10 sobre PDF digital             | **Aprobado** (violeta por defecto)                                           |
| 02  | Fuentes manuscritas de Windows + deformaciones                                                                                       | 2/10 tal cual · 4–5/10 con trucos                     | **Descartado**: gesto repetido; licencia de las fuentes no permite servirlas |
| 03  | Esqueletos procedurales + cinemática + bolígrafo                                                                                     | 7/10                                                  | **Aprobado**: manuscrito por defecto                                         |
| 04  | Trazos reales del dataset UJI (CC BY 4.0)                                                                                            | 7/10                                                  | No se usa: 2 muestras por dígito y estilo español marcado                    |
| 05  | Captura de la letra del usuario + síntesis                                                                                           | 6/10 con letra demo; se esperan 8–9/10 con letra real | **Aprobado para v1.1**                                                       |
| 06  | Integración en PDF                                                                                                                   | —                                                     | `@cantoo/pdf-lib`; estrategias abajo                                         |

## Hallazgos que condicionan la implementación

1. `pdf-lib` 1.17.1 no publica desde 2021 y no maneja PDFs cifrados; `@cantoo/pdf-lib` sí (misma API).
2. **Sello raster:** incrustar dígitos y texturas una vez y reutilizarlos: +0,26 MB en 500 páginas. Un PNG distinto por página: +51 MB.
3. **Manuscrito vector:** un contorno por trazo. Teselar en tramos de distinta opacidad deja costuras visibles en pdf.js y PDFium.
4. **No usar la API de alto nivel en bucle**: cada llamada crea un ExtGState; con `/Resources` compartido entre páginas el PDF llegó a +519 MB y ~100 s. Contenido propio con ExtGState compartidos: +1 MB.
5. `page.getSize()` no sirve para ubicar el folio: usar CropBox ∩ MediaBox y `/Rotate` (también heredado). Receta validada en 11 casos: `laboratorio/06-integracion-pdf/lib/visual.mjs`.
6. Web Worker con OffscreenCanvas + pdf-lib: 500 páginas en ~1 s sin bloquear la interfaz.
7. Sobre PDFs nacidos digitales, cualquier simulación física se ve pegada → aviso en la app.
8. Lo que más realismo da es la **variación correlacionada** (misma máquina, misma mano, deriva lenta), no el ruido independiente.

## Referencias para portar

- Numerador: `laboratorio/01-numerador-mecanico/generar.py`
- Manuscrito procedural: `laboratorio/03-esqueletos-procedurales/generar.py`
- Captura y bolígrafo en JS: `laboratorio/05-captura-propia/{boligrafo,sintesis,perfil}.js`
- PDF: `laboratorio/06-integracion-pdf/` (scripts 00–08 y `lib/`)
