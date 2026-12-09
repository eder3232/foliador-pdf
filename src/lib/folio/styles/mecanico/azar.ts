import { mulberry32 } from "../../random";

/** Generador con distribuciones, reproducible desde la semilla. */
export interface Azar {
  (): number;
  uniforme(a: number, b: number): number;
  /** Entero en [a, b). */
  entero(a: number, b: number): number;
  normal(media: number, desvio: number): number;
  poisson(lambda: number): number;
}

/** FNV-1a de 32 bits: hash estable de las etiquetas (como crc32 en el laboratorio). */
function hash(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Generador independiente para cada combinación (semilla, etiquetas): cambiar cuántos
 * números consume un efecto no altera los demás.
 */
export function azarDe(
  semilla: number,
  ...etiquetas: (string | number)[]
): Azar {
  const base = mulberry32(hash(`${semilla >>> 0}|${etiquetas.join("|")}`));
  const a = (() => base()) as Azar;
  a.uniforme = (lo, hi) => lo + (hi - lo) * base();
  a.entero = (lo, hi) => lo + Math.floor(base() * (hi - lo));
  a.normal = (media, desvio) => {
    // Box-Muller; 1 - u evita log(0).
    const u = 1 - base();
    const v = base();
    return (
      media + desvio * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    );
  };
  a.poisson = (lambda) => {
    const limite = Math.exp(-lambda);
    let k = 0;
    let p = base();
    while (p > limite) {
      k++;
      p *= base();
    }
    return k;
  };
  return a;
}

export const acotar = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));
