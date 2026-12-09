import { PT_POR_CM, type Esquina } from "./config";
import type { GeometriaVisible } from "./pageGeometry";
import type { Aleatorio } from "./random";

export interface OpcionesPosicion {
  esquina: Esquina;
  margenHorizontalCm: number;
  margenVerticalCm: number;
  rotacionGrados: number;
  variacionXCm: number;
  variacionYCm: number;
  variacionGrados: number;
}

/** Tamaño del folio sin girar, en puntos. */
export interface TamanoFolio {
  ancho: number;
  alto: number;
}

/**
 * Dónde va el folio en la página como se ve: centro de su caja (u, v desde arriba a la
 * izquierda, en puntos) y giro en grados, antihorario. El folio gira alrededor de su centro.
 */
export interface Colocacion {
  u: number;
  v: number;
  grados: number;
}

/**
 * Variación de una página, normalizada: cada valor en [-1, 1] es la fracción del máximo
 * configurado. Cada estilo decide cómo se reparte (uniforme e independiente en el digital,
 * deriva correlacionada entre páginas en el mecánico).
 */
export interface Variacion {
  x: number;
  y: number;
  grados: number;
}

/** Variación uniforme e independiente para una página. */
export function variacionUniforme(aleatorio: Aleatorio): Variacion {
  const grados = aleatorio() * 2 - 1;
  const x = aleatorio() * 2 - 1;
  const y = aleatorio() * 2 - 1;
  return { x, y, grados };
}

/** Medio ancho y medio alto de la caja del folio una vez girada. */
export function semiEjesGirados(
  t: TamanoFolio,
  grados: number,
): { su: number; sv: number } {
  const rad = (grados * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    su: (t.ancho * c + t.alto * s) / 2,
    sv: (t.ancho * s + t.alto * c) / 2,
  };
}

function acotar(valor: number, semi: number, lado: number): number {
  // Si el folio no entra, se centra; si entra, no se deja salir de la hoja.
  if (2 * semi >= lado) return lado / 2;
  return Math.min(Math.max(valor, semi), lado - semi);
}

/**
 * Única fuente de verdad de la posición del folio (vista previa y PDF usan esta función).
 * Los márgenes se miden desde los bordes visibles hasta la caja real del folio girado, así
 * en las esquinas derechas queda alineado a la derecha. La variación desplaza y gira el
 * folio hasta ± el máximo indicado. El resultado nunca sale de la hoja.
 */
export function colocarFolio(
  g: GeometriaVisible,
  tamano: TamanoFolio,
  o: OpcionesPosicion,
  variacion: Variacion,
): Colocacion {
  const grados = o.rotacionGrados + variacion.grados * o.variacionGrados;
  const dx = variacion.x * o.variacionXCm * PT_POR_CM;
  const dy = variacion.y * o.variacionYCm * PT_POR_CM;
  const { su, sv } = semiEjesGirados(tamano, grados);
  const mh = o.margenHorizontalCm * PT_POR_CM;
  const mv = o.margenVerticalCm * PT_POR_CM;
  const derecha =
    o.esquina === "superiorDerecha" || o.esquina === "inferiorDerecha";
  const arriba =
    o.esquina === "superiorDerecha" || o.esquina === "superiorIzquierda";
  const u = derecha ? g.ancho - mh - su : mh + su;
  const v = arriba ? mv + sv : g.alto - mv - sv;
  return {
    u: acotar(u + dx, su, g.ancho),
    v: acotar(v + dy, sv, g.alto),
    grados,
  };
}
