import { azarDe } from "../../azar";
import { fisicaDelTrazo } from "./lapicero";
import { construirNumero } from "./numero";
import type { Persona } from "./persona";
import {
  rasterizarTinta,
  type ImagenManuscrita,
  type TintaLapicero,
} from "./tinta";

export { personaDe, CUIDADO_POR_DEFECTO, type Persona } from "./persona";
export {
  TINTAS_LAPICERO,
  type ImagenManuscrita,
  type TintaLapicero,
} from "./tinta";

/** El folio manuscrito de una página: solo números, sin ceros a la izquierda. */
export function dibujarManuscrito(
  folio: number,
  persona: Persona,
  alturaMm: number,
  tinta: TintaLapicero,
  semilla: number,
  indice: number,
  total: number,
): ImagenManuscrita {
  const { trazos, dinamica } = construirNumero(
    String(folio),
    persona,
    alturaMm,
    semilla,
    indice,
    total,
  );
  const r = azarDe(semilla, "lapicero", persona.semilla, indice);
  const fisicos = trazos.map((t) => fisicaDelTrazo(t, persona, dinamica, r));
  return rasterizarTinta(fisicos, tinta, r);
}
