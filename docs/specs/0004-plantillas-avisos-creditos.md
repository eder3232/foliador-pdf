# 0004 — Plantillas, avisos y créditos (cierre de la v1)

- Estado: implementada (2026-12-09)

## Problema

Con los tres estilos listos, a la v1 le falta lo que `docs/PRODUCTO.md` pide fuera de los estilos:

- **Plantillas:** guardar y recuperar configuraciones en el navegador. Quien folia expedientes repite siempre la misma configuración (esquina, distancias, estilo, persona…) y hoy la pierde al recargar.
- **Avisos:** la simulación no reemplaza el foliado físico cuando una entidad lo exige, y sobre un PDF nacido digital (no escaneado) un folio de sello o a mano puede verse pegado encima.
- **Créditos y licencias** de terceros visibles en la app.
- **Sin conexión:** una vez cargada la página, todo funciona sin red. Hoy debería cumplirse, pero nada lo comprueba.

## Comportamiento

### Plantillas

1. Nueva tarjeta **"Plantillas"** al final del panel:
   - Un selector con las plantillas guardadas, por nombre, y el botón **"Aplicar"**.
   - **"Guardar como…"**: un campo de nombre y el botón **"Guardar"**. Si el nombre ya existe, la reemplaza (el botón dice **"Reemplazar"** en ese caso).
   - **"Eliminar"** la plantilla elegida.
2. Una plantilla guarda **toda la configuración**, incluida la persona del manuscrito: aplicar la plantilla trae la misma letra. No guarda la semilla de la variación (cada documento tiene la suya).
3. Se pueden aplicar con o sin archivo cargado; si hay archivo, la vista previa se actualiza.
4. **La última configuración se recuerda:** al volver a abrir la app arranca con la configuración que se usó por última vez, no con la de fábrica. Un botón **"Valores de fábrica"** en la tarjeta la restablece.
5. Robustez: una plantilla de una versión anterior (le faltan campos nuevos) se completa con los valores por defecto. Una plantilla dañada o con valores fuera de rango se ignora sin romper la app. Si el navegador no permite guardar (modo privado, cuota llena), se avisa en la tarjeta y la app sigue funcionando sin plantillas.

### Avisos

6. Al elegir **mecánico** o **manuscrito**, bajo el selector de estilo aparece una nota fija: _"Es una simulación: no reemplaza el foliado físico cuando la entidad lo exige."_
7. Al cargar un PDF, el worker estima si es **escaneado** o **nacido digital**. Si es nacido digital y el estilo es mecánico o manuscrito, aparece un aviso (no bloquea): _"Este PDF no parece escaneado: un folio de sello o a mano puede verse pegado encima del documento. Si se va a imprimir, no hay problema."_ Con el estilo digital no hay aviso.
   - Heurística: una página es "escaneada" si dibuja una imagen que cubre al menos el 80 % de la página (lee el contenido de la página y de sus formularios de primer nivel, solo `q`, `Q`, `cm` y `Do`; las imágenes no se decodifican). El documento es escaneado si lo son al menos la mitad de sus primeras 20 páginas. Los PDF escaneados con OCR (texto invisible encima de la imagen) cuentan como escaneados.

### Créditos

8. Un pie de página con **"Créditos y licencias"**, que abre una página `/creditos` con cada biblioteca que llega al navegador, su licencia y su enlace, y la tipografía de la interfaz (Geist, SIL OFL). Incluye una línea de que los PDF nunca salen del navegador.

### Sin conexión

9. Con la página ya cargada, se puede cargar un PDF, previsualizar, foliar y descargar sin red. (Sin service worker: abrir la app sin conexión queda fuera.)

## Diseño

- `src/lib/plantillas.ts`: guardar, listar, eliminar y leer la última configuración. Recibe un `Storage` (en los tests, uno en memoria), valida con `folioConfigSchema` mezclando con `CONFIG_POR_DEFECTO`, y nunca lanza: si `localStorage` falla, devuelve un estado "no disponible". Una sola clave versionada (`foliador.plantillas.v1`) con `{ ultima, plantillas: { [nombre]: FolioConfig } }`.
- La máquina no cambia: aplicar una plantilla es un `CONFIG.CAMBIAR` con la configuración completa. `RecordarConfiguracion`, montado con la app, restaura la última configuración al hidratar (en un evento, para no romper el prerender) y guarda cada cambio en el acto, suscrito al actor. Primero se probó guardarla desde la tarjeta de plantillas con un retardo de 400 ms: la tarjeta se carga sin SSR y llega tarde, así que podía pisar cambios ya hechos, y una recarga rápida perdía el último cambio.
- `src/lib/pdf/origen.ts`: `pareceEscaneado(doc: PDFDocument): boolean` con pdf-lib (intérprete mínimo del contenido; las imágenes no se decodifican). El mensaje `cargado` del worker agrega `escaneado: boolean`; la máquina lo guarda en el contexto.
- `src/app/creditos/page.tsx`: página estática (Server Component, sin JS del cliente).

## Criterios de aceptación

- [x] Guardar una plantilla, recargar la página y aplicarla deja exactamente la misma configuración (incluida la persona).
- [x] Al recargar, la app arranca con la última configuración usada; "Valores de fábrica" la restablece.
- [x] Una plantilla guardada sin un campo nuevo se aplica con ese campo por defecto; una dañada o fuera de rango se ignora; si `localStorage` lanza, la app funciona y la tarjeta lo dice.
- [x] Los fixtures escaneados (`escaneado.pdf`, y uno con OCR) se detectan como escaneados; `geometria.pdf` y `largo-300.pdf` como nacidos digitales.
- [x] El aviso de PDF nacido digital aparece solo con mecánico o manuscrito; la nota de foliado físico, al elegir esos estilos.
- [x] `/creditos` lista todas las dependencias de producción de `package.json` que llegan al navegador, con su licencia.
- [x] Con la red cortada después de cargar la página, se folia y descarga un PDF (con el build de producción: `pnpm test:e2e:prod`).
- [x] `pnpm check` en verde y en menos de 30 s.

## Tests

| Test                                | Nivel                                                                                                                                        | Criterios                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `src/lib/plantillas.test.ts`        | Propiedad: toda configuración válida guardada se lee igual; casos de campo faltante, dato dañado y `Storage` que lanza                       | Plantillas, robustez                      |
| `tests/fidelidad/origen.test.ts`    | Clasifica los fixtures (se agregan `escaneado.pdf` y `escaneado-ocr.pdf` a `pnpm fixtures`)                                                  | Detección de escaneado                    |
| `src/app/creditos/creditos.test.ts` | Cada dependencia de producción de `package.json` aparece en la lista de créditos (si se agrega una, el test lo exige)                        | Créditos completos                        |
| `e2e/plantillas-avisos.spec.ts`     | Guardar plantilla → recargar → aplicar; aviso de PDF digital; foliar con la red cortada (`context.setOffline`, solo en `pnpm test:e2e:prod`) | Flujo de plantillas, avisos, sin conexión |

## Fuera de alcance

Exportar e importar plantillas como archivo (llega con la v1.1, junto con el perfil de letra), abrir la app sin conexión (service worker / PWA), varios PDF y rango de páginas (v1.2), despliegue en Vercel (se hace aparte, sin spec).
