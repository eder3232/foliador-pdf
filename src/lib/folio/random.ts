/** Generador de números en [0, 1). */
export type Aleatorio = () => number;

/** PRNG mulberry32: rápido, 32 bits, reproducible a partir de la semilla. */
export function mulberry32(semilla: number): Aleatorio {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generador propio de una página: depende solo de (semilla, índice), así la vista previa
 * de la página 37 da lo mismo que la página 37 del proceso completo, sin recorrer las 36 anteriores.
 */
export function aleatorioDePagina(semilla: number, indice: number): Aleatorio {
  let h = (semilla ^ Math.imul(indice + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return mulberry32((h ^ (h >>> 16)) >>> 0);
}

/** Valor uniforme en [-maximo, +maximo]. */
export function simetrico(aleatorio: Aleatorio, maximo: number): number {
  return (aleatorio() * 2 - 1) * maximo;
}

export function nuevaSemilla(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}
