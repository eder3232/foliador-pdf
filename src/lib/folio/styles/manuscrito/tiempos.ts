// Tiempos de un trazo con la ley de potencia 2/3 (laboratorio 05): la mano va más lenta donde
// la curva se cierra y casi se detiene en las esquinas. Sirve para re-temporizar lo capturado
// con mouse (su tiempo real no se parece al de una mano con lapicero) y para el perfil de prueba.
import type { Azar } from "../../azar";
import { smoothstep } from "../../raster";

export interface PuntoXY {
  x: number;
  y: number;
}

export function remuestrearXY(pts: PuntoXY[], paso: number): PuntoXY[] {
  const out: PuntoXY[] = [{ x: pts[0].x, y: pts[0].y }];
  let resto = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg === 0) continue;
    let pos = paso - resto;
    while (pos <= seg) {
      const f = pos / seg;
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
      pos += paso;
    }
    resto = seg - (pos - paso);
  }
  const ultimo = pts[pts.length - 1];
  const fin = out[out.length - 1];
  if (fin.x !== ultimo.x || fin.y !== ultimo.y)
    out.push({ x: ultimo.x, y: ultimo.y });
  return out;
}

export function suavizarXY(pts: PuntoXY[], pasadas: number): PuntoXY[] {
  let a = pts;
  for (let k = 0; k < pasadas; k++) {
    const b = a.map((p) => ({ ...p }));
    for (let i = 1; i < a.length - 1; i++) {
      b[i].x = (a[i - 1].x + 2 * a[i].x + a[i + 1].x) / 4;
      b[i].y = (a[i - 1].y + 2 * a[i].y + a[i + 1].y) / 4;
    }
    a = b;
  }
  return a;
}

/** Índices de las esquinas (giros de más de ~63°) de una polilínea remuestreada. */
export function detectarEsquinas(pts: PuntoXY[]): number[] {
  const n = pts.length;
  const ang = new Float64Array(n);
  for (let i = 3; i < n - 3; i++) {
    const [ax, ay] = [pts[i].x - pts[i - 3].x, pts[i].y - pts[i - 3].y];
    const [bx, by] = [pts[i + 3].x - pts[i].x, pts[i + 3].y - pts[i].y];
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    if (la && lb)
      ang[i] = Math.acos(
        Math.min(1, Math.max(-1, (ax * bx + ay * by) / (la * lb))),
      );
  }
  const esquinas: number[] = [];
  for (let i = 3; i < n - 3; i++) {
    const pico = [-2, -1, 1, 2].every((k) => ang[i] >= ang[i + k]);
    if (ang[i] > 1.1 && pico) esquinas.push(i);
  }
  return esquinas;
}

/**
 * Tiempos (ms) de un trazo en unidades de altura, muestreado a `hz` como un digitalizador.
 * `K` es la ganancia de la ley de potencia (alturas/s con curvatura unitaria).
 */
export function temporizar(
  pts: PuntoXY[],
  esquinas: number[],
  azar: Azar,
  K = azar.uniforme(9, 12),
  hz = 120,
): (PuntoXY & { t: number })[] {
  const n = pts.length;
  if (n < 2) return pts.map((p) => ({ ...p, t: 0 }));
  const s = new Float64Array(n);
  for (let i = 1; i < n; i++)
    s[i] =
      s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const L = s[n - 1] || 1e-6;
  const k = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    let da =
      Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x) -
      Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    k[i] = Math.abs(da) / ((s[i + 1] - s[i - 1]) / 2 || 1e-6);
  }
  // Curvatura suavizada en ±0,05 alturas.
  const ks = new Float64Array(n);
  for (let i = 0, j0 = 0; i < n; i++) {
    while (s[i] - s[j0] > 0.05) j0++;
    let [suma, c] = [0, 0];
    for (let j = j0; j < n && s[j] - s[i] <= 0.05; j++) {
      suma += k[j];
      c++;
    }
    ks[i] = suma / c;
  }
  const esqS = esquinas.map((i) => s[i]);
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let env =
      (0.15 + 0.85 * smoothstep(0, 0.12, s[i])) *
      (0.25 + 0.75 * smoothstep(0, 0.1, L - s[i]));
    for (const se of esqS)
      env *= 0.12 + 0.88 * smoothstep(0, 0.1, Math.abs(s[i] - se));
    v[i] = Math.max(0.25, Math.min(22, K * (ks[i] + 0.7) ** (-1 / 3)) * env);
  }
  const esq = new Set(esquinas);
  const t = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    t[i] = t[i - 1] + ((s[i] - s[i - 1]) / ((v[i] + v[i - 1]) / 2)) * 1000;
    if (esq.has(i - 1)) t[i] += azar.uniforme(12, 45); // pausa breve en la esquina
  }
  const dt = 1000 / hz;
  const out: (PuntoXY & { t: number })[] = [];
  let j = 0;
  for (let tt = 0; tt < t[n - 1]; tt += dt) {
    while (j < n - 2 && t[j + 1] < tt) j++;
    const f = Math.min(1, Math.max(0, (tt - t[j]) / (t[j + 1] - t[j] || 1)));
    out.push({
      x: pts[j].x + (pts[j + 1].x - pts[j].x) * f,
      y: pts[j].y + (pts[j + 1].y - pts[j].y) * f,
      t: tt,
    });
  }
  out.push({ x: pts[n - 1].x, y: pts[n - 1].y, t: t[n - 1] });
  return out;
}
