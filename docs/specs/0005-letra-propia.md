# 0005 — Manuscrito con la letra del usuario (v1.1)

- Estado: implementada (2026-12-09); falta la revisión visual con la letra real del usuario

## Problema

El manuscrito procedural (spec 0003) se ve bien, pero sus números salen de esqueletos diseñados a mano: quien conoce la letra de la persona que folia nota que no es la suya. El laboratorio 05 (`laboratorio/05-captura-propia/INFORME.md`) mostró que capturar la letra real da el mayor salto de realismo (8–9/10 esperado con lápiz o dedo, frente a 7/10 del procedural), porque la forma, la proporción y la variación entre muestras son auténticas.

`docs/PRODUCTO.md` fija el alcance de la v1.1: 5 muestras por dígito con el dedo o lápiz, idealmente en el celular o la tablet; el perfil se exporta como archivo y se importa en la PC; **sin servidor**.

## Comportamiento

### Captura (`/letra`)

1. Nueva página **"Mi letra"** (`/letra`), pensada para el celular, con enlace desde el panel del manuscrito.
2. **Modo guiado** (por defecto en pantallas táctiles): un lienzo grande pide cada dígito, 5 veces cada uno (50 muestras), con una línea base y una guía de altura. Avanza solo tras 1,2 s sin escribir. Botones **Deshacer trazo**, **Borrar muestra**, **Anterior** y **Siguiente**. En 2–3 minutos se completa.
3. **Vista de rejilla** (por defecto con pantalla grande): los 50 recuadros a la vista, para revisar y rehacer cualquiera.
4. Se registra cada punto con su tiempo real y, si es un lápiz, su presión (Pointer Events con eventos agrupados: 120–240 Hz con lápiz). Con lápiz se ignoran los toques del dedo (rechazo de palma).
5. **Con mouse** se muestra un aviso: _"Con el mouse la letra sale torpe. Para un resultado real, abre esta página en tu celular o usa un lápiz."_ Se puede seguir igual (la captura se suaviza y se re-temporiza, como en el laboratorio).
6. Mientras se escribe, una **vista previa** muestra folios de ejemplo ("127", "1045"…) con la tinta real, para ver el resultado antes de terminar.

### El perfil

7. Las muestras forman el **perfil de letra** (formato `foliador-letra/1` del laboratorio, unos 50–150 KB). Se guarda **solo en este navegador** y se avisa: _"Tu letra queda solo en este dispositivo. Úsala para tus propios folios."_
8. **Exportar:** botón **"Enviar a mi PC"**. En el celular abre el menú de compartir del sistema (WhatsApp, correo, Drive…) con el archivo `mi-letra.foliador.json`; donde no se pueda compartir, se descarga el archivo.
9. **Importar:** en la PC, en el panel del manuscrito o en `/letra`, **"Importar mi letra"** acepta el archivo (elegir o soltar). Si ya hay una letra guardada, pregunta antes de reemplazarla.
10. **Un perfil por navegador.** Borrarlo es un botón en `/letra` con confirmación.
11. Un perfil se puede usar cuando **cada dígito tiene al menos 3 muestras**; se recomiendan 5. Si falta alguno, la página dice cuáles.

### En el foliador

12. En el estilo Manuscrito, un selector **"Letra"**: _Procedural_ (la de la spec 0003, con "Otra persona") o _Mi letra_ (habilitado cuando hay un perfil usable).
13. Con "Mi letra" se mantienen el cuidado de la letra (escala la variación entre instancias y la deriva), la tinta, la altura, la posición y la variación. Se ocultan "Otra persona" y la persona.
14. Cada folio usa **muestras reales** de la persona: para cada cifra elige una de sus 5 muestras, sin repetir la que se usó en la misma posición en el folio anterior ni dentro del mismo número ("111"). Sobre la muestra aplica una deformación suave y pequeña (la variación auténtica ya está en las 5 muestras).
15. La tinta (ancho, densidad, saltos, gota, grano, cruces) es la del lapicero de la spec 0003, pero la **velocidad sale del tiempo real** de la muestra, normalizada por la velocidad mediana de la persona (una persona rápida no sale toda llena de saltos). Con mouse, la velocidad se re-temporiza con la ley de potencia 2/3.
16. Las plantillas guardan "Mi letra" como elección, no el perfil: al aplicarlas en un navegador sin perfil, se usa la letra procedural y se avisa.
17. La vista previa sigue siendo la página de salida (ADR 0003).

## Diseño

| Pieza             | Dónde                                                | Qué hace                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Perfil            | `src/lib/folio/styles/manuscrito/perfil.ts` (puro)   | Esquema zod del formato `foliador-letra/1` (enteros en arreglos planos `x,y,t,p`; 0–5 muestras por dígito; límite de tamaño), estadísticas (altura mediana, línea base, velocidad mediana, dispositivo) y `perfilUsable()` |
| Muestras → trazos | `src/lib/folio/styles/manuscrito/muestras.ts` (puro) | Normaliza por la altura mediana, elige la muestra de cada cifra, deforma, compone el número con el espaciado visual por franjas que ya existe y devuelve `TrazoMm` con tiempos                                             |
| Lapicero          | `lapicero.ts` (cambio)                               | Acepta un perfil de velocidad medido en lugar del modelo de mínimo-jerk; el resto de la física no cambia                                                                                                                   |
| Tiempos           | `tiempos.ts` (puro)                                  | Ley de potencia 2/3 del laboratorio: re-temporiza lo capturado con mouse y da el tiempo al perfil de prueba                                                                                                                |
| Almacenamiento    | `src/lib/letraPropia.ts`                             | Guardar, leer y borrar el perfil en `localStorage` (clave `foliador.letraPropia.v1`, separada de las plantillas); nunca lanza                                                                                              |
| Captura           | `src/app/letra/page.tsx` + `src/components/letra/*`  | Lienzo con Pointer Events (`getCoalescedEvents`, `touch-action: none`, `setPointerCapture`), modo guiado, rejilla, exportar (Web Share API con archivo, o descarga) e importar                                             |
| Configuración     | `config.ts`                                          | `letra: "procedural" \| "propia"`                                                                                                                                                                                          |
| Worker            | `pagina.ts`, `protocolo.ts`, `worker.ts`, máquina    | El perfil viaja como `recursos` junto a cada pedido de vista previa o de proceso, y solo cuando la config pide "Mi letra"; el estampador manuscrito lo usa si alcanza (si no, la procedural)                               |

El perfil **nunca sale del navegador** salvo por la acción explícita del usuario ("Enviar a mi PC"), igual que los PDF. No hay ruta de API ni relevo por servidor.

**Abrir `/letra` en el celular:** en la PC, el panel del manuscrito muestra la dirección de `/letra` y un **código QR** con ella (dependencia `qrcode`, MIT, aprobada por el usuario: solo dibuja la imagen, no transfiere datos). Si la PC abrió la app como `localhost`, el QR no le sirve al celular: se avisa y se puede corregir la dirección (la IP de la PC en la red). En la red local por `http://` el navegador no permite el menú de compartir: "Enviar a mi PC" descarga el archivo.

**Requisito previo:** para capturar desde el celular, la app tiene que poder abrirse en el celular: publicada (Vercel) o el servidor de desarrollo accesible en la red local (`pnpm dev:red`, que es `next dev -H 0.0.0.0`; `allowedDevOrigins` en `next.config.ts` deja pasar las IP privadas). El despliegue va aparte, sin spec.

## Criterios de aceptación

- [x] En `/letra`, con lápiz, dedo o mouse (eventos simulados en el e2e), se capturan las 50 muestras; deshacer y borrar funcionan; los puntos guardan tiempo y, con lápiz, presión.
- [x] Exportar y volver a importar el perfil da exactamente el mismo perfil; un archivo dañado, de otro formato o demasiado grande se rechaza con un mensaje claro y no toca el perfil guardado.
- [x] Con "Mi letra", cada cifra de cada folio sale de una muestra real (verificable: la forma normalizada de la cifra queda cerca de una de las 5 muestras y lejos de las de otros dígitos), sin repetir muestra en la misma posición entre folios consecutivos.
- [x] Misma semilla y mismo perfil ⇒ PDF idéntico; vista previa = salida; posición correcta en las 4 esquinas de `geometria.pdf` (mismos tests de fidelidad que el manuscrito, con un perfil de prueba).
- [x] Un perfil con un dígito con menos de 3 muestras no se puede elegir y la página indica cuál falta; una plantilla con "Mi letra" en un navegador sin perfil usa la procedural y avisa.
- [x] 500 páginas agregan menos de 2 MB; 300 páginas en menos de 30 s (≈ 4,5 s en Node con el perfil de prueba; ≈ 2,5 KB por página).
- [ ] Revisión visual del usuario con **su propia letra** capturada en el celular: hoja de 24 folios seguidos a cuidado 0, 40 y 100, comparada con la procedural.
- [x] `pnpm check` en verde y en menos de 30 s.

## Tests

| Test                                               | Nivel                                                                                                                                                                                | Criterios                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| `src/lib/folio/styles/manuscrito/perfil.test.ts`   | Propiedades: todo perfil válido sobrevive exportar → importar; los inválidos se rechazan sin lanzar                                                                                  | Exportar/importar, robustez |
| `src/lib/folio/styles/manuscrito/muestras.test.ts` | Propiedades con un perfil de prueba: cada cifra sale de una muestra de su dígito; no se repite muestra en la misma posición entre folios consecutivos                                | Muestras reales             |
| `tests/fidelidad/letra-propia.test.ts`             | Fidelidad con pdf.js: posición, número invisible, determinismo, vista previa = salida, peso                                                                                          | Igual que el manuscrito     |
| `e2e/letra.spec.ts`                                | Capturar las 50 muestras con trazos simulados (incluido `pointerType: "pen"` con presión vía CDP), exportar, importar en otro contexto del navegador, foliar con "Mi letra" y releer | Flujo completo              |

El perfil de prueba sale de los esqueletos del procedural (con tiempos de la ley de potencia 2/3), como el perfil demo del laboratorio: no hace falta versionar letra de nadie.

## Fuera de alcance

- Relevo por servidor o un QR que transfiera el perfil (el PRODUCTO lo excluye: sin servidor). El QR solo lleva la dirección de la página.
- Varios perfiles por navegador ("mi letra", "la de Juan").
- Aprender el espaciado real con números completos escritos de corrido (hallazgo del laboratorio; mejora posible después).
- Firmas, rúbricas o cualquier cosa que no sea el número del folio.
- Varios PDF y rango de páginas (v1.2).
