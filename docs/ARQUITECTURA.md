# Arquitectura

> Estado: **propuesta**. Se actualiza a medida que se implementa; si el código y este documento discrepan, se corrige uno de los dos en el mismo cambio.

## Módulos

```
src/
  app/                    Rutas de Next (App Router). La página principal monta la app cliente; /creditos, créditos y licencias.
  components/
    ProveedorUi.tsx       Densidad de forge-ui: compacta con mouse, cómoda en pantallas táctiles (spec 0006)
    foliador/             Componentes de la app ("use client"); el panel de configuración es un Inspector de forge-ui
                          (`filas.tsx`: filas con restablecer al valor de fábrica)
  lib/
    folio/                NÚCLEO PURO — sin React, Next, DOM ni canvas
      numbering.ts        Secuencia de folios (inicio, sentido, rango, continuidad entre archivos)
      numeroALetras.ts    Número → texto en español (solo estilo digital)
      layout.ts           Config + geometría visible de la página → posición, rotación y alineación (en puntos PDF)
      pageGeometry.ts     CropBox ∩ MediaBox + /Rotate (heredado) → sistema de coordenadas "como se ve"
      random.ts           PRNG con semilla
      azar.ts             Azar con etiquetas (`azarDe(semilla, ...etiquetas)`): cada cosa tiene su propio generador y no depende del orden
      deriva.ts           Deriva correlacionada entre páginas (posición y giro) de los estilos simulados
      raster.ts           Mapas de píxeles: desenfoque, ruido, distancia al borde, giro
      config.ts           Tipos, valores por defecto y validación (zod)
    plantillas.ts         Plantillas y última configuración en `localStorage` (recibe el almacén; nunca lanza)
    letraPropia.ts        Perfil de letra propia en `localStorage` (spec 0005; nunca lanza)
      styles/             Estilos de folio (interfaz común, ver abajo)
        digital.ts
        mecanico/         Numerador mecánico: glifos, máquina, documento (deriva y tinta), golpe, sello (máscara de alfa)
        manuscrito/       Manuscrito: esqueletos, persona, composición del número, cinemática y lapicero, raster de la tinta;
                          letra propia: perfil (formato y validación), muestras (elección y deformación), tiempos (ley 2/3)
    pdf/
      stamp.ts            Estampa con @cantoo/pdf-lib (recursos compartidos, contenido propio, sin la API ingenua); elige el estilo
      selloRaster.ts      Emisión de la tinta raster: imagen con /SMask de 4 bits + Multiply + número invisible (ADR 0004)
      estampadorMecanico.ts, estampadorManuscrito.ts   Estampadores de los estilos simulados
      pagina.ts           Tipos comunes del estampado y lectura de las cajas de la página
      worker.ts           Web Worker: carga, estampa la página de vista previa o el documento completo, reporta progreso, permite cancelar
      origen.ts           ¿Escaneado o nacido digital? (imagen que cubre ≥ 80 % de la página, sin decodificar imágenes)
      cliente.ts          Cliente tipado del worker (lado de la página)
      protocolo.ts        Mensajes entre la página y el worker
  machine/                Máquina XState de la app (una principal) y sus actores invocados
```

Regla de dependencias: `lib/folio` no importa nada del resto. `lib/pdf` importa `lib/folio`. `machine/` y los componentes importan todo lo anterior. Nunca al revés.

## Estilos de folio

Cada estilo recibe el folio, la semilla, el índice de página y su configuración, y devuelve en datos puros lo que hay que dibujar (líneas de texto, una máscara raster o contornos vectoriales) más el **recuadro** que ocupa, que `layout()` usa para alinear y mantener el folio dentro de la hoja. También decide la **variación** de la página (normalizada en [-1, 1]): uniforme e independiente en el digital, deriva correlacionada en el mecánico y el manuscrito. `lib/pdf` convierte el dibujo en operadores del PDF.

| Estilo             | Salida en el PDF                                                                                     | Notas (evidencia en `docs/analisis/laboratorio-2026-12.md`)                               |
| ------------------ | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Digital            | Texto con fuente estándar del PDF (Helvetica / Courier), sin incrustar                               | Determinista, sin aleatoriedad salvo la de posición si se activa                          |
| Numerador mecánico | Raster: una imagen por página con máscara de alfa de 4 bits y Multiply (≈ 3 KB por página, ADR 0004) | Violeta por defecto; 6 ruedas; tinta que se agota y se recarga; desgaste fijo por rueda   |
| Manuscrito         | Raster con la misma emisión que el numerador (≈ 2,4 KB por página, ampliación del ADR 0004)          | Por defecto: esqueletos procedurales. v1.1: perfil con la letra del usuario. Solo números |

La vista previa **es** la página de salida: el worker estampa la página visible con el mismo `stamp()` y pdf.js la dibuja (ADR 0003). No hay un segundo dibujador.

## Flujo de datos

```
Archivo ──► máquina ──► Worker (carga con @cantoo/pdf-lib)
                │
                ├──► Vista previa: Worker estampa la página visible ──► bytes de 1 página ──► pdf.js la dibuja
                │
                └──► Procesar: Worker estampa todas (estilo ──► layout() ──► stamp()) ──► Blob ──► descarga
```

## Sistema de coordenadas

El origen de los bugs de la versión anterior. Reglas:

1. **Unidad interna: punto PDF.** `1 cm = 72 / 2.54 ≈ 28.3465 pt`. La config se expresa en cm y se convierte una sola vez.
2. **Nunca usar `page.getSize()` para ubicar el folio.** La geometría visible es `CropBox ∩ MediaBox` (con su origen, que no tiene por qué ser `0,0`) más `/Rotate`, que puede venir heredado del árbol de páginas.
3. **Rotación de página (`/Rotate` 90/180/270):** las esquinas "superior/derecha" se refieren a la página _como se ve_. `layout()` trabaja en el espacio visible y `pageGeometry` lo transforma al espacio sin rotar; la rotación del folio se compensa con la de la página.
4. **Alineación:** en esquinas derechas el folio se alinea a la derecha usando su recuadro real, para que nunca se salga de la hoja.
5. **Pivote de rotación del folio:** el punto ancla.
6. **Vista previa:** pdf.js dibuja la página ya estampada; no hay conversiones de coordenadas fuera de `layout()` y `pageGeometry` (en la versión anterior había un 1,33 sobrante y el zoom se aplicaba dos veces).

## Estado (XState v5)

Una máquina principal; las reglas están en el ADR 0001. Detalle en `docs/specs/0001-nucleo-y-estilo-digital.md`:

- `sinArchivo` → `cargando` (invoke `fromPromise`: lee el PDF con pdf.js y su geometría) → `listo` | `errorCarga`
- `listo` acepta `CONFIG.CAMBIAR` (parcial validado con zod) en cualquier momento; si había un resultado, deja de valer.
- `listo` → `procesando` (invoke `fromCallback`: el worker; reenvía `PROGRESO`; al salir del estado se termina el worker) → `terminado` (resultado listo para descargar) | `errorProceso`
- `CANCELAR` en `procesando` vuelve a `listo`. `ARCHIVO.CARGAR` en cualquier estado reinicia el flujo.
- Región paralela `vistaPrevia`: cada cambio de página, config o semilla reinicia un actor que pide al worker la página estampada.

Las plantillas de configuración se guardan en `localStorage` con un módulo propio (`lib/plantillas.ts`), fuera de la máquina: aplicar una es un `CONFIG.CAMBIAR` con la configuración completa. `RecordarConfiguracion` (montado con la app) restaura la última configuración al hidratar y guarda cada cambio suscrito al actor; la tarjeta de plantillas se carga sin SSR porque lee `localStorage` al iniciar.

**Sin conexión:** cada proceso crea su propio worker (para cancelarlo al instante), así que sin red su script sale de la caché HTTP. Funciona con el build de producción porque `public/_headers` marca `/_next/static/*` como `immutable` (ADR 0006); el servidor de desarrollo no cachea, por eso esa prueba corre con `pnpm test:e2e:prod`. Abrir la app sin conexión (service worker) queda fuera de la v1.

### Letra propia (spec 0005)

La página `/letra` (`components/letra/`) captura 5 muestras por dígito con Pointer Events y las guarda en `localStorage` con `lib/letraPropia.ts`; nunca van a un servidor: pasan a la PC solo con "Enviar a mi PC" (menú de compartir o descarga) e "Importar mi letra". En el foliador, `RecordarLetra` lleva el perfil a la máquina (`PERFIL.CAMBIAR`, y de nuevo si otra pestaña lo cambia). El perfil no es parte de la configuración: viaja al worker como `recursos` junto a cada pedido, solo con "Mi letra", y el estampador manuscrito lo usa si tiene al menos 3 muestras por dígito; si no, dibuja con la letra procedural y el panel lo avisa. La elección de muestras depende del folio anterior, así que se recorre en orden de página con `cursor`, como la deriva: la vista previa de la página _i_ sale igual que en el documento.
