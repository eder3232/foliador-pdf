# 0003 — La vista previa es la página de salida

- Fecha: 2026-12-09
- Estado: aceptada

## Contexto

La arquitectura inicial tenía dos dibujadores del folio: uno en canvas para la vista previa (`lib/render/`) y otro con pdf-lib para el PDF. Aunque compartieran `layout()`, cada estilo (texto, raster del numerador, trazos vectoriales del manuscrito) habría que dibujarlo dos veces y mantener las dos versiones idénticas. Ese desfase entre vista previa y resultado fue uno de los bugs de `foliador-vite`.

## Decisión

El worker estampa **solo la página visible** con la misma función `stamp()` del proceso completo (copia esa página a un documento de una página y le pasa su índice real, el total de páginas y la semilla) y pdf.js renderiza esos bytes. No hay dibujador de vista previa.

El estilo digital usa las **fuentes estándar del PDF** (Helvetica, Helvetica negrita, Courier negrita): texto real y seleccionable, sin descargar ni incrustar archivos de fuente, y con métricas exactas desde pdf-lib.

## Consecuencias

- Lo que se ve es lo que se descarga, por construcción y para los tres estilos.
- Desaparece `lib/render/`.
- Cada actualización cuesta un estampado de una página más un render (estimado 20–80 ms); se agrupan los cambios seguidos con una espera corta. Sin arrastre interactivo del folio en la v1.
- Las fuentes estándar solo dibujan caracteres WinAnsi (incluye tildes y ñ); el prefijo se valida contra ese conjunto.
