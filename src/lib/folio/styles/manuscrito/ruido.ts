// Utilidades 1D: ruido suave, filtro gaussiano y derivadas.
import { azarDe, type Azar } from "../../azar";

/** Filtro gaussiano 1D con bordes extendidos (como `mode="nearest"`). */
export function suavizar(x: Float64Array, sigma: number): Float64Array {
  if (sigma < 0.3) return x.slice();
  const r = Math.ceil(sigma * 3);
  const k = new Float64Array(2 * r + 1);
  let suma = 0;
  for (let i = -r; i <= r; i++)
    suma += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  const n = x.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++)
      s += x[Math.min(n - 1, Math.max(0, i + j))] * k[j + r];
    out[i] = s / suma;
  }
  return out;
}

/**
 * Ruido 1D suave de desvío ≈ 1 (gaussiano filtrado). Se normaliza con el desvío TEÓRICO
 * del filtro: con pocas muestras el empírico es diminuto y dividir por él traslada trazos
 * enteros (bug encontrado en el laboratorio).
 */
export function ruidoSuave(n: number, sigma: number, azar: Azar): Float64Array {
  if (n <= 1) return new Float64Array(n);
  const sg = Math.max(sigma, 0.5);
  const pad = Math.floor(3 * sigma) + 2;
  const w = new Float64Array(n + 2 * pad);
  for (let i = 0; i < w.length; i++) w[i] = azar.normal(0, 1);
  const s = suavizar(w, sg).subarray(pad, pad + n);
  const f = Math.sqrt(2 * Math.sqrt(Math.PI) * sg);
  return Float64Array.from(s, (v) => v * f);
}

/** Ruido suave a lo largo de las páginas (valor en x, con correlación de ~`escala` páginas). */
export function ruidoDePaginas(
  semilla: number,
  etiqueta: string,
  x: number,
  escala: number,
): number {
  const u = x / escala;
  const k = Math.floor(u);
  const t = u - k;
  const v = (j: number) => azarDe(semilla, etiqueta, j).normal(0, 1);
  // B-spline cúbico uniforme; 1,32 compensa la varianza que pierde al promediar.
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    1.32 *
    (((1 - 3 * t + 3 * t2 - t3) / 6) * v(k - 1) +
      ((4 - 6 * t2 + 3 * t3) / 6) * v(k) +
      ((1 + 3 * t + 3 * t2 - 3 * t3) / 6) * v(k + 1) +
      (t3 / 6) * v(k + 2))
  );
}

/** Derivada por diferencias centrales (unilaterales en los extremos), como `np.gradient`. */
export function gradiente(x: Float64Array): Float64Array {
  const n = x.length;
  const g = new Float64Array(n);
  if (n < 2) return g;
  g[0] = x[1] - x[0];
  g[n - 1] = x[n - 1] - x[n - 2];
  for (let i = 1; i < n - 1; i++) g[i] = (x[i + 1] - x[i - 1]) / 2;
  return g;
}
