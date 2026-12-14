# 0006 — Interfaz con forge-ui

- Estado: implementada (2026-12-13)

## Problema

La interfaz está hecha con shadcn/ui en su tema neutro: funciona, pero se ve genérica y no es la de los demás programas del autor. Además, la configuración es una columna de cinco tarjetas largas: para volver a un valor de fábrica hay que restablecer todo. Y en «Posición», que es lo que más se ajusta, solo hay deslizadores: no se puede escribir un número exacto. El ADR 0005 decide pasar a `@eder3232/forge-ui`. Esta spec dice cómo queda la interfaz.

## Comportamiento

Lo que hace la app no cambia: mismo flujo, mismos textos y mismos avisos. Cambian el aspecto y la forma del panel de configuración.

### Tema y tipografía

1. Colores, tipografía y radios de forge-ui: violeta como color de la app (botón principal, foco, deslizadores), neutros con un tinte violeta, **Roboto**, esquinas de 4px. Solo tema claro.
2. **Densidad** `compact` (campos de 40px). En pantallas táctiles (`pointer: coarse`: celular, tablet) pasa a `comfortable` (campos de 56px y pulgar del deslizador de 20px), sobre todo por `/letra`.

### Panel de configuración (Inspector)

3. Las tarjetas pasan a **secciones plegables** de un Inspector, en el mismo orden: **Estilo, Posición, Variación entre hojas, Apariencia, Numeración**. Todas empiezan abiertas. El plegado no se recuerda.
4. Cada opción es una **fila**: etiqueta a la izquierda y control a la derecha. Cuando el valor difiere del de fábrica, aparece un botón **«Restablecer»** en la fila; su tooltip dice el valor de fábrica. Cada sección tiene además un restablecer para todas sus filas.
   - Valor de fábrica: el de `CONFIG_POR_DEFECTO`. En «Variación entre hojas», el del estilo elegido (`VARIACION_POR_ESTILO`): un mecánico recién elegido no aparece como «modificado».
5. **Posición:** «Distancia al borde lateral», «Distancia al borde superior/inferior» y «Giro» llevan **un deslizador y, al lado, el número exacto** con su unidad (cm, °). Los dos cambian juntos. El número se ajusta con las flechas (Shift ×10), con botones +/- y escribiéndolo; la vista previa se actualiza en vivo.
6. Los demás deslizadores (variación, desgaste, cuidado, alturas, tamaño, opacidad) siguen siendo deslizadores, con su valor o su nombre («Gastado») visible.
7. «Número inicial» y «Dígitos (ceros)» son campos numéricos (`SimpleNumberInput`), sin `<input type="number">`. Un valor fuera de rango no se acepta, como hoy.
8. Los selectores son el `Select` de forge-ui; el prefijo y el nombre de la plantilla, `TextField`. El color del estilo digital sigue siendo el selector nativo, dibujado con los tokens del tema.
9. **Plantillas** es la última sección del Inspector, con lo mismo de hoy («Aplicar», «Eliminar», «Guardar»/«Reemplazar», «Valores de fábrica»).
10. Los avisos (no reemplaza el foliado físico, PDF no escaneado, letra incompleta, el navegador no permite guardar) usan el `Alert` de forge-ui: advertencia en ámbar, error en rojo **con icono**.

### Resto de la pantalla

11. **Zona de carga:** la misma, con los colores del tema.
12. **Barra de acciones:** `Button` de forge-ui («Foliar documento» es el botón principal violeta, «Descargar PDF foliado» también al terminar) y `LinearProgress` mientras folia.
13. **Visor:** los botones de página y zoom son `IconButton` con tooltip («Página anterior», «Acercar»…). La vista previa no cambia.
14. Encabezado y pie: los mismos textos, con la tipografía del tema.

### Mi letra (`/letra`)

15. Botones de forge-ui. Para «Borrar mi letra» se usa el diálogo de confirmación de forge-ui en lugar de la confirmación en línea. Los avisos van con `Alert`. Los lienzos y la vista previa de la letra no cambian.

### Créditos (`/creditos`)

16. Arriba, la ficha **`HitagiCredits`** de forge-ui (la zona de marca): «Foliador PDF», la versión del `package.json`, «Gracias a» con los nombres de las bibliotecas y la ráfaga de entrada, que se salta con un clic. La fuente de la marca (Shippori Mincho) se carga solo en esta página.
17. Debajo sigue la **tabla de licencias** de la spec 0004, ahora con forge-ui y sin shadcn, radix ni Geist (sans), y con Roboto (Apache-2.0).

## Diseño

- `@eder3232/forge-ui@0.10.6` (versión fija). `globals.css`: `@import "tailwindcss"; @import "@eder3232/forge-ui/theme.css";` sin el tema de shadcn. `layout.tsx`: Roboto con `--font-roboto`, `UiConfigProvider` (con la densidad táctil) en un componente cliente.
- Se borran `src/components/ui/`, `components.json` y las dependencias `radix-ui`, `class-variance-authority`, `cn`, `tw-animate-css` y `shadcn` (dev). `src/lib/utils.ts` (`cn`) pasa a usar el `cn` de forge-ui.
- `campos.tsx` (`Campo`, `Selector`) se reemplaza por filas del Inspector. El cálculo de «modificado» y del valor de fábrica va en una función pura junto a `config.ts`, sin React.
- `CLAUDE.md` («Componentes de shadcn/ui…» → reglas de forge-ui) y `docs/ARQUITECTURA.md` (módulo `components/ui`) se actualizan.

## Criterios de aceptación

- [x] Ningún import de `@/components/ui`, `radix-ui`, `class-variance-authority` ni `cn` (el paquete); `components.json` borrado.
- [x] Las e2e existentes pasan. Único cambio admitido: «Número inicial» se busca con el rol `textbox` en vez de `spinbutton`.
- [x] Cambiar la esquina y luego pulsar «Restablecer Esquina» la devuelve a «Superior derecha». El botón no aparece mientras el valor es el de fábrica.
- [x] Con el estilo mecánico recién elegido, la sección «Variación entre hojas» no aparece modificada.
- [x] En Posición, mover el deslizador cambia el número y escribir el número mueve el deslizador. En los dos casos la vista previa se actualiza sin salir del campo.
- [x] Los avisos conservan su `data-testid` y su rol (`status`/`alert`). Un aviso de error lleva icono.
- [x] `/creditos` muestra la ficha de Hitagi y la tabla de licencias. `creditos.test.ts` sigue exigiendo cada dependencia de producción.
- [x] En un celular (390 px, táctil) los campos miden 56px y `/letra` se usa entera sin zoom.
- [x] JavaScript del build (gzip) a lo más 830 KB, lo medido en la prueba de montaje con shadcn todavía instalado.
- [x] Revisión a ojo: inicio, PDF cargado, cada estilo, foliando, terminado, `/letra` y `/creditos`, en escritorio y en celular.
- [x] `pnpm check` en verde y en menos de 30 s; `pnpm test:e2e` y `pnpm test:e2e:prod` en verde.

## Tests

| Test                                                               | Nivel                                                                                                                                                                  | Criterios                                                 |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `src/lib/folio/config.test.ts` (nuevo)                             | Propiedad: para toda configuración válida y todo estilo, una clave sale «modificada» si y solo si difiere de su valor de fábrica (el de la variación, según el estilo) | Restablecer por campo; mecánico recién elegido sin marcas |
| `e2e/foliar.spec.ts`, `letra.spec.ts`, `plantillas-avisos.spec.ts` | E2e existentes (con el cambio de rol de «Número inicial»)                                                                                                              | Flujo completo sin regresiones                            |
| `e2e/inspector.spec.ts` (nuevo)                                    | E2e: restablecer la esquina; deslizador y número exacto sincronizados con la vista previa                                                                              | Restablecer, Posición                                     |
| `src/app/creditos/creditos.test.ts`                                | El existente, con la lista nueva                                                                                                                                       | Créditos completos                                        |

El aspecto (tema, densidad táctil, avisos con icono, créditos) se revisa a ojo con capturas: un test de snapshots está prohibido por `CLAUDE.md`, y forge-ui ya prueba sus componentes. El peso del JavaScript se mide una vez con el build, sin test.

## Fuera de alcance

Modo oscuro, recordar las secciones plegadas, cambiar textos o el flujo, funciones nuevas, e historias de Storybook para el foliador.
