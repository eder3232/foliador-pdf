# 0005 — Interfaz con forge-ui en vez de shadcn/ui

- Fecha: 2026-12-13
- Estado: aceptada (2026-12-13, con la spec 0006)
- Reemplaza la fila «UI» del ADR 0001 (shadcn/ui + Tailwind CSS 4). El resto del ADR 0001 sigue vigente.

## Contexto

La interfaz usa 7 componentes de shadcn/ui (`button`, `card`, `input`, `label`, `progress`, `select`, `slider`) con el tema neutro por defecto y la tipografía Geist. Funciona, pero se ve genérica y no es la de los demás programas del autor, que usan su propia librería: `@eder3232/forge-ui`. Es pública en npm (MIT), está hecha sobre Base UI y Tailwind CSS 4, y sus campos replican el diseño de Material UI.

Antes de decidir se hizo una prueba de montaje en una copia del repositorio (sin tocar este):

| Prueba                                                                      | Resultado                                                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Instalar `@eder3232/forge-ui`                                               | Sin conflictos con React 19.3, Next 16.5, Tailwind 4.3 ni TypeScript 5                                               |
| Cambiar solo el tema (tokens y Roboto)                                      | Los componentes shadcn toman los colores sin romperse: los 18 tokens que usa el foliador existen con el mismo nombre |
| Pasar el panel de configuración, la barra de acciones y el visor a forge-ui | `tsc`, ESLint y build de producción en verde; **las 7 e2e pasan sin cambios**                                        |
| Peso del JavaScript (gzip)                                                  | 717 → 830 KB (+16 %) con shadcn todavía instalado; la tabla de datos de forge-ui no entra al paquete                 |

Faltaban dos piezas, que se agregaron a forge-ui (0.10.6) antes de esta decisión:

- **`Slider`**: el de shadcn quedaba sin ancho dentro de las filas del Inspector.
- **`SimpleNumberInput`**: un campo numérico sin fórmulas sobre el `NumberField` de Base UI. El `NumberInput` de forge-ui es una celda de Excel, con fórmulas, y aquí no hacen falta. `<input type="number">` no se usa: degrada demasiado la usabilidad.

## Decisión

| Área        | Elección                                                                                                                                                                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Componentes | `@eder3232/forge-ui` (entradas `/core` y `/app`), **versión fija** en `package.json`                                                                                                                                                                                                                                |
| Navegación  | **Ninguna shell** de forge-ui. El foliador es una herramienta de una sola tarea (cargar → ajustar mirando la vista previa → foliar), sin etapas (Resolve) ni un modelo que se manipula (workspace). De la capa de aplicación solo se usa el **Inspector** (`InspectorSection`, `PropertyRow`) para la configuración |
| Tema        | El de forge-ui: violeta («Ciruela») como color de la app, neutros violáceos, **Roboto**, radios de 4px. Solo tema claro, como hoy                                                                                                                                                                                   |
| Marca       | La página de créditos usa `HitagiCredits` (zona de marca de forge-ui) sobre la tabla de licencias. En el resto de la interfaz, nada de marca                                                                                                                                                                        |
| Se quita    | shadcn/ui (`src/components/ui/`, `components.json`), `radix-ui`, `class-variance-authority`, `cn`, `tw-animate-css` y la fuente Geist (sans)                                                                                                                                                                        |

Se acepta el +16 % de JavaScript; debería bajar al quitar shadcn y radix (la spec 0006 lo mide).

## Consecuencias

- La interfaz se ve y se comporta como la de los demás programas del autor. Lo que forge-ui mejora (campos, accesibilidad, densidad) llega con solo subir la versión.
- Depende de una librería propia: subir de versión es una decisión explícita (versión fija) y se prueba con las e2e.
- Si al foliador le falta algo, se agrega a forge-ui solo cuando le sirve a más de un programa. Lo que es solo del foliador (zona para soltar el PDF, lienzo de la letra, vista previa, selector de color) se queda en este repositorio.
- `docs/ARQUITECTURA.md` (módulo `components/ui`) y `CLAUDE.md` («Componentes de shadcn/ui: agregar solo los que se usan») se actualizan en la implementación.
