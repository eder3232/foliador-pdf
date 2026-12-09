export type Sentido = "ascendente" | "descendente";

/**
 * Número de folio de la página `indice` (desde 0) en un documento de `total` páginas.
 * En sentido descendente la última página lleva `inicio` (práctica de los expedientes:
 * se folia de atrás hacia adelante).
 */
export function folioDePagina(
  indice: number,
  total: number,
  inicio: number,
  sentido: Sentido,
): number {
  return sentido === "ascendente"
    ? inicio + indice
    : inicio + (total - 1 - indice);
}

/** Número con ceros a la izquierda hasta `digitos` (0 = sin ceros). */
export function formatearNumero(n: number, digitos: number): string {
  return String(n).padStart(digitos, "0");
}
