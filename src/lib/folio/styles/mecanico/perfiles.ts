/** Tintas de sello: color a densidad 1 sobre blanco (laboratorio 01). */
export const TINTAS = {
  violeta: [104, 58, 160],
  azul: [40, 78, 172],
  negro: [52, 52, 58],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Tinta = keyof typeof TINTAS;

/** Cuánto se notan el uso y los defectos de la máquina: 0 = como nuevo, 100 = muy gastado. */
export type Desgaste = number;
export const DESGASTE_MINIMO = 0;
export const DESGASTE_MAXIMO = 100;
export const DESGASTE_POR_DEFECTO = 50;

/** Intensidad de cada efecto para un nivel de desgaste. */
export interface Perfil {
  /** Multiplica la desalineación fija de las ruedas. */
  desalineacion: number;
  /** Tinta mínima justo antes de recargar (la máxima es 1). */
  tintaMinima: number;
  /** Amplitud de la textura de la goma. */
  texturaGoma: number;
  /** Probabilidad de que un tipo tenga una zona aplastada. */
  zonaAplastada: number;
  /** Muescas por tipo, en promedio. */
  muescas: number;
  /** Multiplica el moteado y los huecos sin tinta. */
  cobertura: number;
  probDobleGolpe: number;
  probArrastre: number;
}

/**
 * Perfiles de referencia; entre ellos se interpola linealmente. 100 es la demostración del
 * laboratorio; 50 ("normal") es más suave, porque un desgaste exagerado parece un filtro.
 */
const REFERENCIAS: [Desgaste, Perfil][] = [
  [
    0,
    {
      desalineacion: 0.15,
      tintaMinima: 0.85,
      texturaGoma: 0.02,
      zonaAplastada: 0,
      muescas: 0,
      cobertura: 0.25,
      probDobleGolpe: 0,
      probArrastre: 0,
    },
  ],
  [
    25,
    {
      desalineacion: 0.4,
      tintaMinima: 0.75,
      texturaGoma: 0.03,
      zonaAplastada: 0,
      muescas: 0,
      cobertura: 0.4,
      probDobleGolpe: 0,
      probArrastre: 0,
    },
  ],
  [
    50,
    {
      desalineacion: 0.75,
      tintaMinima: 0.55,
      texturaGoma: 0.07,
      zonaAplastada: 0.35,
      muescas: 0.6,
      cobertura: 0.8,
      probDobleGolpe: 0.02,
      probArrastre: 0.01,
    },
  ],
  [
    100,
    {
      desalineacion: 1,
      tintaMinima: 0.4,
      texturaGoma: 0.09,
      zonaAplastada: 0.5,
      muescas: 1.1,
      cobertura: 1,
      probDobleGolpe: 0.05,
      probArrastre: 0.035,
    },
  ],
];

export function perfilDe(desgaste: Desgaste): Perfil {
  const d = Math.min(DESGASTE_MAXIMO, Math.max(DESGASTE_MINIMO, desgaste));
  let k = 1;
  while (k < REFERENCIAS.length - 1 && REFERENCIAS[k][0] < d) k++;
  const [d0, p0] = REFERENCIAS[k - 1];
  const [d1, p1] = REFERENCIAS[k];
  const t = (d - d0) / (d1 - d0);
  const mezcla = {} as Perfil;
  for (const clave of Object.keys(p0) as (keyof Perfil)[]) {
    mezcla[clave] = p0[clave] + (p1[clave] - p0[clave]) * t;
  }
  return mezcla;
}
