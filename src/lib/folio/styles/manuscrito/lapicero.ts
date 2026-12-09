// Cinemática y lapicero: para cada muestra del trazo, ancho, densidad de tinta, saltos,
// grano y estrías. Portado de `pen_physics` del laboratorio 03.
import type { Azar } from "../../azar";
import { smoothstep } from "../../raster";
import type { Dinamica, TrazoMm } from "./numero";
import type { Persona } from "./persona";
import { gradiente, ruidoSuave, suavizar } from "./ruido";

/** Paso de muestreo del trazo, en mm (≈ 0,7 px a 3× de 300 ppp). */
export const PASO_MM = 0.02;

export interface TrazoFisico {
  x: Float64Array;
  y: Float64Array;
  /** Tangente unitaria. */
  tx: Float64Array;
  ty: Float64Array;
  /** Longitud de arco acumulada (mm). */
  s: Float64Array;
  ancho: Float64Array;
  densidad: Float64Array;
  /** Salto de tinta: 1 sin salto; su centro y ancho laterales (en medios anchos). */
  salto: Float64Array;
  saltoCentro: Float64Array;
  saltoAncho: Float64Array;
  grano: Float64Array;
  estrias: Float64Array;
}

/** Remuestreo por longitud de arco; devuelve también la longitud de arco de cada esquina. */
function remuestrear(t: TrazoMm) {
  const pts = [t.pts[0]];
  const tiempos = [t.t?.[0] ?? 0];
  const presiones = [t.presion?.[0] ?? -1];
  const mapa = [0];
  for (let i = 1; i < t.pts.length; i++) {
    const [a, b] = [pts[pts.length - 1], t.pts[i]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) {
      pts.push(b);
      tiempos.push(t.t?.[i] ?? 0);
      presiones.push(t.presion?.[i] ?? -1);
    }
    mapa.push(pts.length - 1);
  }
  const acum = [0];
  for (let i = 1; i < pts.length; i++) {
    acum.push(
      acum[i - 1] +
        Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
    );
  }
  const L = acum[acum.length - 1];
  const n = Math.max(Math.floor(L / PASO_MM) + 1, 3);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const s = new Float64Array(n);
  const tm = new Float64Array(n);
  const pr = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const si = (L * i) / (n - 1);
    s[i] = si;
    while (j < acum.length - 2 && acum[j + 1] < si) j++;
    const tramo = acum[j + 1] - acum[j] || 1;
    const u = Math.min(1, Math.max(0, (si - acum[j]) / tramo));
    const b = pts[Math.min(j + 1, pts.length - 1)];
    const k = Math.min(j + 1, pts.length - 1);
    x[i] = pts[j][0] + (b[0] - pts[j][0]) * u;
    y[i] = pts[j][1] + (b[1] - pts[j][1]) * u;
    tm[i] = tiempos[j] + (tiempos[k] - tiempos[j]) * u;
    pr[i] =
      presiones[j] < 0 || presiones[k] < 0
        ? -1
        : presiones[j] + (presiones[k] - presiones[j]) * u;
  }
  const esquinas = [...new Set(t.esquinas.map((c) => mapa[c]))]
    .sort((a, b) => a - b)
    .map((c) => acum[c]);
  return { x, y, s, L, esquinas, tm, pr, conTiempo: t.t !== undefined };
}

function tangentes(x: Float64Array, y: Float64Array) {
  const gx = gradiente(x);
  const gy = gradiente(y);
  for (let i = 0; i < gx.length; i++) {
    const m = Math.hypot(gx[i], gy[i]) + 1e-12;
    gx[i] /= m;
    gy[i] /= m;
  }
  return { tx: gx, ty: gy };
}

/** Campana de mínimo-jerk por pieza (lenta en esquinas) × ley de potencia 2/3. */
function velocidadModelo(
  esquinas: number[],
  s: Float64Array,
  L: number,
  curv: Float64Array,
  din: Dinamica,
): Float64Array {
  const DS = PASO_MM;
  const bordes = [0, ...esquinas, L];
  const pisos = [0.35, ...esquinas.map(() => 0.1), 0.6];
  const campana = new Float64Array(s.length);
  for (let i = 0; i < bordes.length - 1; i++) {
    const [a, b] = [bordes[i], bordes[i + 1]];
    const alcance = Math.min(1, (b - a) / 2.5) ** 0.5; // piezas cortas no llegan al máximo
    for (let k = 0; k < s.length; k++) {
      if (s[k] < a || s[k] > b) continue;
      const u = (s[k] - a) / Math.max(b - a, 1e-6);
      const piso = pisos[i] * (1 - u) + pisos[i + 1] * u;
      const mj = 16 * u * u * (1 - u) * (1 - u);
      campana[k] = piso + (alcance - piso * alcance) * mj ** 0.6;
    }
  }
  const v = suavizar(
    Float64Array.from(
      campana,
      (b, k) => b * (1 + Math.abs(curv[k]) * 1.4) ** (-1 / 3),
    ),
    0.15 / DS,
  ).map((vk) => Math.min(1.25, Math.max(0.03, vk * din.velocidad * 0.95)));

  return v;
}

/**
 * Velocidad medida (letra propia): mm/ms → alturas/s, relativa a la velocidad típica de la
 * persona; así una persona rápida no sale toda llena de saltos ni una lenta empastada.
 */
function velocidadMedida(
  tm: Float64Array,
  s: Float64Array,
  din: Dinamica,
): Float64Array {
  const DS = PASO_MM;
  const n = s.length;
  const ref = din.velocidadReferencia ?? 6;
  // Diferencias en una ventana de ±0,25 mm: el muestreo del digitalizador es irregular.
  const w = Math.max(1, Math.round(0.25 / DS));
  const crudo = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const [a, b] = [Math.max(0, k - w), Math.min(n - 1, k + w)];
    const dt = (tm[b] - tm[a]) / 1000;
    const alturasPorSeg = dt > 0 ? (s[b] - s[a]) / din.alturaMm / dt : ref;
    crudo[k] = (0.75 * alturasPorSeg) / ref;
  }
  return suavizar(crudo, 0.15 / DS).map((vk) =>
    Math.min(1.25, Math.max(0.03, vk * din.velocidad * 0.95)),
  );
}

export function fisicaDelTrazo(
  t: TrazoMm,
  persona: Persona,
  din: Dinamica,
  r: Azar,
): TrazoFisico {
  const DS = PASO_MM;
  const m = remuestrear(t);
  const { s, L } = m;
  const n = s.length;
  // Temblor fisiológico: desplazamiento normal suave.
  let { tx, ty } = tangentes(m.x, m.y);
  const temblor = ruidoSuave(n, 0.5 / DS, r);
  let x: Float64Array = Float64Array.from(
    m.x,
    (v, i) => v - ty[i] * temblor[i] * persona.temblorMm,
  );
  let y: Float64Array = Float64Array.from(
    m.y,
    (v, i) => v + tx[i] * temblor[i] * persona.temblorMm,
  );
  // Las esquinas reales están algo redondeadas.
  x = suavizar(x, 0.035 / DS);
  y = suavizar(y, 0.035 / DS);
  ({ tx, ty } = tangentes(x, y));
  const ang = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let a = Math.atan2(ty[i], tx[i]);
    if (i > 0) {
      while (a - ang[i - 1] > Math.PI) a -= 2 * Math.PI;
      while (a - ang[i - 1] < -Math.PI) a += 2 * Math.PI;
    }
    ang[i] = a;
  }
  const curv = suavizar(
    Float64Array.from(gradiente(ang), (v) => v / DS),
    0.08 / DS,
  );

  // Velocidad: la medida (letra propia) o la del modelo.
  const v = m.conTiempo
    ? velocidadMedida(m.tm, s, din)
    : velocidadModelo(m.esquinas, s, L, curv, din);
  // Presión: media de la persona, ruido lento, más al bajar; rampas de apoyo y despegue.
  const ruidoP = ruidoSuave(n, 0.8 / DS, r);
  const apoyo = r.uniforme(0.08, 0.2);
  const despegue = r.uniforme(0.2, 0.55) * (0.7 + 0.5 * din.velocidad);
  const p = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const baja = Math.min(1, Math.max(0, ty[k])); // y hacia abajo
    let pk = persona.presion * (1 + 0.12 * ruidoP[k]) + 0.1 * baja - 0.05;
    pk *= 0.55 + 0.45 * smoothstep(0, apoyo, s[k]);
    pk *= 0.4 + 0.6 * smoothstep(L, L - despegue, s[k]);
    // Con lápiz, la presión real manda (60 %); la simulada da las rampas y el ruido.
    if (m.pr[k] >= 0) pk = 0.6 * m.pr[k] + 0.4 * pk;
    p[k] = Math.min(1.1, Math.max(0.03, pk));
  }

  // Ancho y densidad de tinta.
  const flujo = ruidoSuave(n, 1.5 / DS, r);
  const ancho = new Float64Array(n);
  const densidad = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const vv = Math.min(1, Math.max(0, v[k]));
    ancho[k] =
      persona.lapiceroMm *
      (0.74 + 0.36 * p[k]) *
      (1.07 - 0.22 * vv) *
      (0.55 + 0.45 * smoothstep(L, L - despegue * 0.8, s[k])); // cola afinada
    densidad[k] =
      persona.cargaTinta *
      (0.42 + 0.72 * p[k]) *
      (1.2 - 0.45 * vv) *
      (1 + 0.08 * flujo[k]);
  }
  // Gota al inicio, o arranque seco.
  const u = r();
  if (u < persona.probGota) {
    const bl = r.uniforme(0.12, 0.3);
    const fa = r.uniforme(0.15, 0.4);
    const fd = r.uniforme(0.3, 0.7);
    for (let k = 0; k < n; k++) {
      const bump = Math.exp(-0.5 * (s[k] / (bl * 0.6)) ** 2);
      ancho[k] *= 1 + fa * bump;
      densidad[k] *= 1 + fd * bump;
    }
  } else if (u < persona.probGota + 0.15) {
    const seco = r.uniforme(0.2, 0.5);
    for (let k = 0; k < n; k++)
      densidad[k] *= 0.45 + 0.55 * smoothstep(0, seco, s[k]);
  }

  // Saltos de tinta: más rápido, en una dirección y al girar. Vacían una franja lateral.
  const sd = (persona.direccionSaltos * Math.PI) / 180;
  const [dx, dy] = [Math.cos(sd), -Math.sin(sd)];
  let salto: Float64Array = new Float64Array(n).fill(1);
  const saltoCentro = new Float64Array(n);
  const saltoAncho = new Float64Array(n).fill(0.5);
  let i = Math.floor(0.2 / DS);
  while (i < n - Math.floor(0.15 / DS)) {
    const vv = Math.min(1, Math.max(0, v[i]));
    const dir =
      1 +
      1.2 * Math.min(1, Math.max(0, tx[i] * dx + ty[i] * dy)) +
      (curv[i] > 0.3 ? 0.6 : 0);
    const riesgo = persona.tasaSaltos * vv * vv * dir * (1.2 - p[i]);
    if (r() < riesgo * DS) {
      const largo = Math.floor(r.uniforme(0.08, 0.45) / DS);
      const prof = r.uniforme(0, 0.45);
      const c0 = r.uniforme(-0.5, 0.5);
      const deriva = r.normal(0, 0.4);
      const w = r.uniforme(0.18, 0.6);
      const fin = Math.min(n, i + largo);
      for (let k = i; k < fin; k++) {
        salto[k] = Math.min(salto[k], prof);
        saltoCentro[k] = c0 + (deriva * (k - i)) / Math.max(fin - i - 1, 1);
        saltoAncho[k] = w;
      }
      i += largo + Math.floor(0.3 / DS);
    }
    i++;
  }
  salto = suavizar(salto, 0.03 / DS);

  const grano = new Float64Array(n);
  const estrias = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const vv = Math.min(1, Math.max(0, v[k]));
    grano[k] = Math.min(
      0.85,
      Math.max(0.05, 0.18 + 0.6 * vv - 0.55 * (p[k] - 0.5)),
    );
    estrias[k] = Math.min(0.35, 0.06 + 0.22 * vv);
  }
  return {
    x,
    y,
    tx,
    ty,
    s,
    ancho,
    densidad,
    salto,
    saltoCentro,
    saltoAncho,
    grano,
    estrias,
  };
}
