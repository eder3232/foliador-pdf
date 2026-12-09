# Arquitectura

> Estado: **propuesta**. Se actualiza a medida que se implementa; si el código y este documento discrepan, se corrige uno de los dos en el mismo cambio.

## Módulos

```
src/
  app/                    Rutas de Next (App Router). La página principal monta la app cliente.
  components/
    ui/                   Componentes de shadcn/ui (solo los usados)
    foliador/             Componentes de la app ("use client")
  lib/
    folio/                NÚCLEO PURO — sin React, Next, DOM ni canvas
      numbering.ts        Secuencia de folios (inicio, sentido, rango, continuidad entre archivos)
      numeroALetras.ts    Número → texto en español (solo estilo digital)
      layout.ts           Config + geometría visible de la página → posición, rotación y alineación (en puntos PDF)
      pageGeometry.ts     CropBox ∩ MediaBox + /Rotate (heredado) → sistema de coordenadas "como se ve"
      random.ts           PRNG con semilla
      config.ts           Tipos, valores por defecto y validación (zod)
      styles/             Estilos de folio (interfaz común, ver abajo)
        digital.ts
        mechanical.ts     Numerador mecánico: modelo de máquina, documento y golpe
        handwritten/      Manuscrito: esqueletos procedurales, perfil de escritor, cinemática, modelo de bolígrafo
    render/               Dibuja la salida de un estilo en un canvas (OffscreenCanvas o DOM): la usan la vista previa y el worker
    pdf/
      stamp.ts            Estampa con @cantoo/pdf-lib (recursos compartidos, contenido propio, sin la API ingenua)
      worker.ts           Web Worker: carga, estampa, reporta progreso, permite cancelar
  machine/                Máquina XState de la app (una principal) y sus actores invocados
```

Regla de dependencias: `lib/folio` no importa nada del resto. `lib/render` y `lib/pdf` importan `lib/folio`. `machine/` y los componentes importan todo lo anterior. Nunca al revés.

## Estilos de folio

Tres estilos con la **misma interfaz**: reciben el texto del folio, la semilla, el índice de página y la configuración del estilo, y devuelven una **descripción de dibujo** independiente del destino:

- trazos vectoriales (contornos rellenos, con color, opacidad y modo de mezcla), y/o
- referencias a imágenes raster reutilizables (p. ej. dígitos del numerador con sus texturas) con su transformación,
- más el **recuadro** que ocupa, que `layout()` usa para alinear y mantener el folio dentro de la hoja.

| Estilo             | Salida en el PDF                                                                                                    | Notas (evidencia en `docs/analisis/laboratorio-2026-12.md`)                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Digital            | Texto vectorial con fuente OFL incrustada                                                                           | Determinista, sin aleatoriedad salvo la de posición si se activa                          |
| Numerador mecánico | Raster: dígitos y texturas incrustados **una vez** y reutilizados en todas las páginas                              | Violeta por defecto; 6 ruedas; tinta que se agota y se recarga; desgaste fijo por rueda   |
| Manuscrito         | Vector: **un contorno por trazo** (nunca tramos teselados: dejan costuras) + contornos superpuestos para la presión | Por defecto: esqueletos procedurales. v1.1: perfil con la letra del usuario. Solo números |

La vista previa y el worker dibujan la **misma** descripción con la **misma** semilla: lo que se ve es lo que se obtiene.

## Flujo de datos

```
Archivo ──► máquina ──► Vista previa: pdf.js dibuja la página ──► estilo(folio, semilla) ──► layout() ──► render en canvas superpuesto
                │
                └──► Worker: estilo(...) ──► layout() ──► stamp() con @cantoo/pdf-lib ──► Blob ──► descarga
```

## Sistema de coordenadas

El origen de los bugs de la versión anterior. Reglas:

1. **Unidad interna: punto PDF.** `1 cm = 72 / 2.54 ≈ 28.3465 pt`. La config se expresa en cm y se convierte una sola vez.
2. **Nunca usar `page.getSize()` para ubicar el folio.** La geometría visible es `CropBox ∩ MediaBox` (con su origen, que no tiene por qué ser `0,0`) más `/Rotate`, que puede venir heredado del árbol de páginas.
3. **Rotación de página (`/Rotate` 90/180/270):** las esquinas "superior/derecha" se refieren a la página _como se ve_. `layout()` trabaja en el espacio visible y `pageGeometry` lo transforma al espacio sin rotar; la rotación del folio se compensa con la de la página.
4. **Alineación:** en esquinas derechas el folio se alinea a la derecha usando su recuadro real, para que nunca se salga de la hoja.
5. **Pivote de rotación del folio:** el punto ancla. La vista previa rota alrededor del mismo punto.
6. **Vista previa:** pdf.js a escala `s` dibuja 1 pt = `s` px CSS en el espacio visible. Sin otros factores (en la versión anterior había un 1,33 sobrante y el zoom se aplicaba dos veces).

## Estado (XState v5)

Una máquina principal; las reglas están en el ADR 0001. Esquema inicial (se detalla en la spec de la v1):

- `sinArchivo` → `cargando` (invoke `fromPromise`: lee el PDF con pdf.js y su geometría) → `listo` | `errorCarga`
- `listo` acepta `CONFIG.CAMBIAR` (parcial validado con zod) en cualquier momento; si había un resultado, deja de valer.
- `listo` → `procesando` (invoke `fromCallback`: el worker; reenvía `PROGRESO`; al salir del estado se termina el worker) → `terminado` (resultado listo para descargar) | `errorProceso`
- `CANCELAR` en `procesando` vuelve a `listo`. `ARCHIVO.CARGAR` en cualquier estado reinicia el flujo.

Las plantillas de configuración se guardan en `localStorage` con un módulo propio, fuera de la máquina.
