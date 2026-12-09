import type { Contenido } from "../config";
import { formatearNumero } from "../numbering";
import { numeroALetras } from "../numeroALetras";
import type { TamanoFolio } from "../layout";

/** Métricas de la fuente ya escaladas al tamaño elegido (las da quien dibuja). */
export interface MedidorTexto {
  ancho(texto: string): number;
  /** Altura sobre la línea base. */
  ascendente: number;
  /** Profundidad bajo la línea base (positiva). */
  descendente: number;
}

export interface LineaDigital {
  texto: string;
  /** Inicio de la línea base, relativo al centro de la caja (y hacia arriba), en puntos. */
  x: number;
  y: number;
}

export interface DibujoDigital extends TamanoFolio {
  lineas: LineaDigital[];
}

export interface OpcionesDigital {
  contenido: Contenido;
  digitos: number;
  prefijo: string;
}

/** Separación entre las dos líneas de "ambos", relativa a la altura de línea. */
const INTERLINEA = 0.25;

export function textosDelFolio(folio: number, o: OpcionesDigital): string[] {
  const numero = formatearNumero(folio, o.digitos);
  switch (o.contenido) {
    case "numero":
      return [o.prefijo + numero];
    case "letras":
      return [o.prefijo + numeroALetras(folio)];
    case "ambos":
      return [o.prefijo + numero, numeroALetras(folio)];
  }
}

/** Folio digital: una o dos líneas centradas entre sí, dentro de una caja centrada en el origen. */
export function dibujoDigital(
  folio: number,
  o: OpcionesDigital,
  m: MedidorTexto,
): DibujoDigital {
  const textos = textosDelFolio(folio, o);
  const altoLinea = m.ascendente + m.descendente;
  const separacion = altoLinea * INTERLINEA;
  const anchos = textos.map((t) => m.ancho(t));
  const ancho = Math.max(...anchos);
  const alto = textos.length * altoLinea + (textos.length - 1) * separacion;
  const lineas = textos.map((texto, i) => ({
    texto,
    x: -anchos[i] / 2,
    y: alto / 2 - m.ascendente - i * (altoLinea + separacion),
  }));
  return { ancho, alto, lineas };
}
