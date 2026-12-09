import { azarDe } from "../../azar";
import { fisicaDelTrazo } from "./lapicero";
import { construirNumeroPropio, type Banco } from "./muestras";
import { construirNumero } from "./numero";
import { personaDe, type Persona } from "./persona";
import {
  rasterizarTinta,
  type ImagenManuscrita,
  type TintaLapicero,
} from "./tinta";

export { personaDe, CUIDADO_POR_DEFECTO, type Persona } from "./persona";
export { prepararBanco, recorrerElecciones, type Banco } from "./muestras";
export {
  perfilATexto,
  perfilDeTexto,
  perfilUsable,
  perfilVacio,
  estadisticas,
  DIGITOS,
  MUESTRAS_MINIMAS,
  MUESTRAS_POR_DIGITO,
  type Digito,
  type Dispositivo,
  type Muestra,
  type PerfilLetra,
  type PuntoCaptura,
} from "./perfil";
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

/**
 * El folio con la letra propia (spec 0005): muestras reales de la persona y el lapicero de
 * siempre. `eleccion` dice qué muestra usa cada cifra (`recorrerElecciones`).
 */
export function dibujarManuscritoPropio(
  folio: number,
  eleccion: number[],
  banco: Banco,
  cuidado: number,
  alturaMm: number,
  tinta: TintaLapicero,
  semilla: number,
  indice: number,
  total: number,
): ImagenManuscrita {
  const { trazos, dinamica } = construirNumeroPropio(
    String(folio),
    eleccion,
    banco,
    alturaMm,
    cuidado,
    semilla,
    indice,
    total,
  );
  // La tinta y el lapicero son de la persona (estables); el temblor ya viene en la captura.
  const persona = { ...personaDe(banco.semilla, cuidado), temblorMm: 0 };
  const r = azarDe(semilla, "lapiceroPropio", banco.semilla, indice);
  const fisicos = trazos.map((t) => fisicaDelTrazo(t, persona, dinamica, r));
  return rasterizarTinta(fisicos, tinta, r);
}
