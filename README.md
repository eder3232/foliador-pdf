# Foliador PDF

Folia documentos PDF en el navegador: pone en cada página su número correlativo (el folio), como se pide al presentar expedientes y documentos de obra. **El archivo nunca sale de tu computadora**: no se sube a ningún servidor.

**Pruébalo:** [foliador-pdf.vercel.app](https://foliador-pdf.vercel.app)

## Tres estilos de folio

| Estilo                 | Qué simula                                                                                                         | Contenido                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| **Digital**            | Folio puesto por computadora                                                                                       | Números (`000012`), letras (`DOCE`) o ambos, con prefijo opcional (`FOLIO N°`)                                                   |
| **Numerador mecánico** | Sello de un foliador de ruedas: ruedas desalineadas, tinta que se agota y se recarga, desgaste y presión variables | Solo números, 6 dígitos                                                                                                          |
| **Manuscrito**         | Folio escrito a mano con lapicero azul, con la misma mano en todo el documento                                     | Solo números. También **con tu propia letra**: la capturas en el celular (5 muestras por dígito) y la pasas a la PC como archivo |

En el mecánico y el manuscrito la variación es coherente (la misma máquina o la misma mano de principio a fin) y reproducible: cada documento tiene su semilla y un botón para regenerarla.

## Cómo se usa

1. Arrastra o elige un PDF.
2. Elige el estilo y ajusta posición, rotación, color, opacidad, tamaño, número inicial y sentido.
3. Revisa la vista previa: es **idéntica** al resultado.
4. Procesa (con progreso y opción de cancelar) y descarga `<nombre>-foliado.pdf`.

Las configuraciones se pueden guardar como plantillas en el navegador.

## Lo que cuida

- **La vista previa es la salida:** posición, rotación, tamaño, color, opacidad y textura coinciden con el PDF generado.
- **PDFs difíciles:** páginas rotadas (también por herencia), CropBox distinto del MediaBox, tamaños mezclados y PDFs cifrados con restricciones de edición.
- **Cientos de páginas sin congelar la pantalla:** el procesamiento corre en un Web Worker.
- **Archivos livianos:** menos de 2 MB extra para 500 páginas en cualquier estilo.
- **Sin conexión:** una vez cargada la página, no depende de CDNs externos.

## Límites

- El mecánico y el manuscrito simulan **solo el número de folio**: nunca firmas, rúbricas ni sellos de personas o entidades.
- Una simulación no reemplaza el foliado físico cuando una entidad lo exige. La app lo advierte.
- Sobre PDFs nacidos digitales (no escaneados), el mecánico y el manuscrito pueden verse pegados encima. La app también lo advierte.

## Cómo está hecho

Next.js 16 (App Router, 100 % en el cliente), TypeScript, [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) para escribir el PDF, [pdf.js](https://github.com/mozilla/pdf.js) para la vista previa, XState para el flujo, un Web Worker para el procesamiento y [`@eder3232/forge-ui`](https://www.npmjs.com/package/@eder3232/forge-ui) para la interfaz. Tests con Vitest y fast-check (propiedades) y Playwright (de punta a punta).

Antes de escribir código, cada técnica se probó en `laboratorio/` (numerador mecánico, letra manuscrita, integración con PDF, visor), con su informe. Las decisiones están en `docs/decisiones/` y las especificaciones en `docs/specs/`.

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm check        # tipos, lint, formato y tests
pnpm test:e2e     # Playwright
```

## Créditos

Las bibliotecas de terceros y sus licencias se ven en la app, en `/creditos`. El experimento `laboratorio/04-dataset-uji/` usa _UJI Pen Characters (Version 2)_, de M. Castro, D. Llorens, A. Marzal y J. Vilar (2008), UCI Machine Learning Repository, [doi:10.24432/C5FG8S](https://doi.org/10.24432/C5FG8S), bajo licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). El dataset no está en el repositorio, y el manuscrito de la app usa trazos generados por código.

---

Hecho por [eder3232](https://eder3232.com) · Tecnología para un mundo mejor
