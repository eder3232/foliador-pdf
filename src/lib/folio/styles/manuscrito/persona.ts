// Quién escribe: un perfil fijo (desde su semilla) que se reconoce en todas las páginas.
import { acotar, azarDe } from "../../azar";
import { alofonos, ESQUELETOS } from "./esqueletos";

export const CUIDADO_POR_DEFECTO = 40;

export interface Persona {
  semilla: number;
  /** Inclinación en grados (+ = a la derecha). */
  inclinacion: number;
  /** Multiplica la altura configurada. */
  alturaRelativa: number;
  /** Multiplica el ancho de las cifras. */
  anchoRelativo: number;
  /** Separación entre cifras, en alturas. */
  espaciado: number;
  /** Inclinación de la línea base (+ = sube a la derecha). */
  inclinacionBase: number;
  presion: number;
  velocidad: number;
  /** Ancho nominal de la línea del lapicero, en mm. */
  lapiceroMm: number;
  cargaTinta: number;
  /** Cuánto varía entre una vez y otra. */
  variacion: number;
  /** Deformación propia y fija de cada dígito. */
  amplitudEstilo: number;
  /** Saltos de tinta por mm a velocidad máxima, y dirección donde más salta. */
  tasaSaltos: number;
  direccionSaltos: number;
  probGota: number;
  temblorMm: number;
  /** Alófono preferido de cada dígito y cuántas veces lo usa. */
  alofono: Record<string, string>;
  consistencia: number;
  /** Probabilidad de que dos cifras casi se toquen. */
  probPegadas: number;
  /** Cuánto se cansa hacia el final del expediente. */
  cansancio: number;
}

/**
 * Persona desde su semilla, ajustada por el cuidado de la letra (0 muy prolija, 100
 * apurada). Los rangos salen de los tres escritores del laboratorio 03.
 */
export function personaDe(semilla: number, cuidado: number): Persona {
  const r = azarDe(semilla, "persona");
  const c = acotar(cuidado, 0, 100) / 100;
  const alofono: Record<string, string> = {};
  for (const d of Object.keys(ESQUELETOS)) {
    const opciones = alofonos(d);
    alofono[d] = opciones[r.entero(0, opciones.length)];
  }
  return {
    semilla,
    inclinacion: acotar(r.normal(8, 4.5), 0, 18) + 4 * (c - 0.4),
    alturaRelativa: r.uniforme(0.92, 1.08),
    anchoRelativo: r.uniforme(0.9, 1.12),
    espaciado: r.uniforme(0.2, 0.28),
    inclinacionBase: acotar(r.normal(-0.8, 1.2), -3, 1.5),
    presion: r.uniforme(0.5, 0.82),
    velocidad: r.uniforme(0.85, 1.2) * (0.85 + 0.4 * c),
    lapiceroMm: r.uniforme(0.35, 0.45),
    cargaTinta: r.uniforme(0.92, 1.08),
    variacion: r.uniforme(0.85, 1.15) * (0.6 + 0.65 * c),
    amplitudEstilo: 0.03,
    tasaSaltos: r.uniforme(0.25, 0.9) * (0.4 + 1.5 * c),
    direccionSaltos: r.uniforme(30, 90),
    probGota: r.uniforme(0.2, 0.5),
    temblorMm: r.uniforme(0.006, 0.012),
    alofono,
    consistencia: 0.96 - 0.1 * c,
    probPegadas: 0.03 + 0.22 * c,
    cansancio: 0.5 + c,
  };
}
