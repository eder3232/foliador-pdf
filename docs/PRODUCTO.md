# Producto — Foliador PDF

## Qué es

Una herramienta web que **folia** documentos PDF: estampa en cada página un número correlativo (el folio), como se exige al presentar expedientes y documentos de obra. Todo ocurre en el navegador; el archivo nunca se sube a un servidor.

## Para quién

Personas que preparan expedientes (técnicos, administrativos, de obra) y necesitan foliar PDFs de decenas a cientos de páginas, a veces escaneados, rápido y sin instalar nada.

## Flujo principal

1. Cargar un PDF (arrastrar o elegir).
2. Elegir estilo, configurar el folio y verlo en la vista previa, **idéntica** al resultado.
3. Procesar (con progreso real y opción de cancelar).
4. Descargar `<nombre-original>-foliado.pdf`.

## Estilos de folio

| Estilo                 | Qué simula                                                                                                                                      | Contenido                                                                  | Por defecto                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Digital**            | Folio puesto por computadora                                                                                                                    | Números (`000012`), letras (`DOCE`) o ambos; prefijo opcional (`FOLIO N°`) | Fuente sans, negro                                                                                              |
| **Numerador mecánico** | Sello de un foliador de ruedas: desalineación por rueda, tinta irregular que se agota y se recarga, desgaste fijo, presión y posición variables | **Solo números**, 6 dígitos                                                | Violeta (alternativas: azul, negro)                                                                             |
| **Manuscrito**         | Folio escrito a mano con lapicero                                                                                                               | **Solo números**, sin ceros a la izquierda                                 | Azul de bolígrafo; trazos procedurales con perfil de escritor. Desde v1.1, también **con la letra del usuario** |

En los estilos mecánico y manuscrito la variación es coherente (la misma máquina o la misma mano en todo el documento) y reproducible: la semilla es fija por documento y hay un botón "Regenerar".

## Opciones comunes

| Grupo      | Opciones                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| Posición   | Esquina (superior/inferior × izquierda/derecha), ajuste X/Y en cm, rotación en grados                               |
| Variación  | Máximos de desplazamiento y rotación por página (en mecánico y manuscrito vienen con valores realistas por defecto) |
| Apariencia | Color, opacidad (0–100 %), tamaño                                                                                   |
| Numeración | Número inicial, sentido (desde la primera o desde la última página), ceros a la izquierda (digital y mecánico)      |
| Plantillas | Guardar y recuperar configuraciones en el navegador                                                                 |

## Versiones

- **v1:** un PDF, vista previa idéntica al resultado, los 3 estilos (manuscrito con trazos procedurales), plantillas, descarga.
- **v1.1:** manuscrito con **la letra del usuario**: captura de 5 muestras por dígito con el dedo o lápiz, idealmente abriendo la app en el celular o la tablet; el perfil se exporta como archivo y se importa en la PC. Sin servidor.
- **v1.2:** varios PDFs con numeración continua y rango de páginas a foliar (p. ej. omitir la carátula).

Despliegue: sitio estático en Cloudflare, en `foliador.eder3232.com` (ADR 0006).

## Requisitos no funcionales

- La vista previa coincide con el PDF generado (posición, rotación, tamaño, color, opacidad, textura).
- Funciona con: páginas rotadas (`/Rotate`, también heredado), CropBox distinto del MediaBox, tamaños de página mezclados, PDFs cifrados con restricciones de edición.
- La UI no se congela con PDFs de cientos de páginas (procesamiento en Web Worker).
- El PDF resultante no crece de forma desproporcionada (referencia: < 2 MB extra para 500 páginas en cualquier estilo).
- Funciona sin conexión una vez cargada la página (nada se carga de CDNs externos).
- Números en letras sin límite práctico (no una tabla fija).

## Límites y avisos

- Mecánico y manuscrito simulan **solo el número de folio**. No se simulan firmas, rúbricas ni sellos de personas o entidades.
- La app avisa que una simulación no reemplaza el foliado físico cuando una entidad lo exige.
- Sobre PDFs nacidos digitales (sin escanear), los estilos mecánico y manuscrito pueden verse pegados: la app lo advierte.
- Créditos y licencias de terceros visibles en la app.

## Fuera de alcance

- Subir archivos a un servidor o guardarlos en la nube.
- OCR, edición de contenido, firma digital, compresión.
- Cuentas de usuario.
