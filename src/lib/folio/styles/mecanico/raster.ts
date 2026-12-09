// Operaciones de imagen en escala de grises (Float32), sin dependencias ni DOM.
import type { Azar } from "./azar";

export interface Mapa {
  w: number;
  h: number;
  d: Float32Array;
}

export function crearMapa(w: number, h: number, valor = 0): Mapa {
  const d = new Float32Array(w * h);
  if (valor !== 0) d.fill(valor);
  return { w, h, d };
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Desenfoque gaussiano separable con bordes extendidos. */
export function desenfocar(m: Mapa, sigma: number): Mapa {
  if (sigma <= 0.05) return { w: m.w, h: m.h, d: m.d.slice() };
  const r = Math.ceil(sigma * 3);
  const k = new Float32Array(2 * r + 1);
  let suma = 0;
  for (let i = -r; i <= r; i++)
    suma += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= suma;
  const { w, h } = m;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fila = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        s += m.d[fila + xx] * k[i + r];
      }
      tmp[fila + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
        s += tmp[yy * w + x] * k[i + r];
      }
      out[y * w + x] = s;
    }
  }
  return { w, h, d: out };
}

/** Pesos del B-spline cúbico uniforme para la fracción t. */
function bspline(t: number, p: Float32Array) {
  const t2 = t * t;
  const t3 = t2 * t;
  p[0] = (1 - 3 * t + 3 * t2 - t3) / 6;
  p[1] = (4 - 6 * t2 + 3 * t3) / 6;
  p[2] = (1 + 3 * t + 3 * t2 - 3 * t3) / 6;
  p[3] = t3 / 6;
}

/**
 * Value noise fractal: rejilla aleatoria interpolada con B-spline cúbico (separable),
 * varias octavas. Normalizado a media 0 y desvío 1, como en el laboratorio.
 */
export function ruidoValor(
  w: number,
  h: number,
  celdaPx: number,
  azar: Azar,
  octavas = 2,
  persistencia = 0.5,
): Mapa {
  const out = new Float32Array(w * h);
  const pesos = new Float32Array(4);
  let amp = 1;
  let c = celdaPx;
  for (let o = 0; o < octavas; o++) {
    const ce = Math.max(c, 1);
    const gw = Math.ceil(w / ce) + 4;
    const gh = Math.ceil(h / ce) + 4;
    const g = new Float32Array(gw * gh);
    for (let i = 0; i < g.length; i++) g[i] = azar();
    const ox = azar() * ce;
    const oy = azar() * ce;
    // Interpolación en x para cada fila de la rejilla.
    const filas = new Float32Array(gh * w);
    for (let x = 0; x < w; x++) {
      const gx = (x + ox) / ce;
      const i0 = Math.floor(gx);
      bspline(gx - i0, pesos);
      for (let j = 0; j < gh; j++) {
        const b = j * gw + i0;
        filas[j * w + x] =
          pesos[0] * g[b] +
          pesos[1] * g[b + 1] +
          pesos[2] * g[b + 2] +
          pesos[3] * g[b + 3];
      }
    }
    // Interpolación en y.
    for (let y = 0; y < h; y++) {
      const gy = (y + oy) / ce;
      const j0 = Math.floor(gy);
      bspline(gy - j0, pesos);
      const f0 = j0 * w;
      for (let x = 0; x < w; x++) {
        out[y * w + x] +=
          amp *
          (pesos[0] * filas[f0 + x] +
            pesos[1] * filas[f0 + w + x] +
            pesos[2] * filas[f0 + 2 * w + x] +
            pesos[3] * filas[f0 + 3 * w + x]);
      }
    }
    amp *= persistencia;
    c /= 2;
  }
  let media = 0;
  for (let i = 0; i < out.length; i++) media += out[i];
  media /= out.length;
  let varianza = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] -= media;
    varianza += out[i] * out[i];
  }
  const desvio = Math.sqrt(varianza / out.length) + 1e-6;
  for (let i = 0; i < out.length; i++) out[i] /= desvio;
  return { w, h, d: out };
}

/** Distancia euclídea 1D al cuadrado (Felzenszwalb y Huttenlocher). */
function edt1d(
  f: Float32Array,
  n: number,
  out: Float32Array,
  v: Int32Array,
  z: Float32Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Para cada píxel "dentro", distancia (en px) al píxel "fuera" más cercano; 0 fuera. */
export function distanciaAlBorde(
  dentro: Uint8Array,
  w: number,
  h: number,
): Float32Array {
  const INF = 1e20;
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const o = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = dentro[i] ? INF : 0;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = d[y * w + x];
    edt1d(f, h, o, v, z);
    for (let y = 0; y < h; y++) d[y * w + x] = o[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = d[y * w + x];
    edt1d(f, w, o, v, z);
    for (let x = 0; x < w; x++) d[y * w + x] = Math.sqrt(o[x]);
  }
  return d;
}

/** Gira el mapa alrededor de su centro (interpolación bilineal), agrandando el lienzo. */
export function rotar(m: Mapa, grados: number, relleno = 0): Mapa {
  if (Math.abs(grados) < 1e-3) return m;
  const rad = (grados * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const w = Math.ceil(Math.abs(m.w * c) + Math.abs(m.h * s));
  const h = Math.ceil(Math.abs(m.w * s) + Math.abs(m.h * c));
  const out = crearMapa(w, h, relleno);
  const cx0 = (m.w - 1) / 2;
  const cy0 = (m.h - 1) / 2;
  const cx1 = (w - 1) / 2;
  const cy1 = (h - 1) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Rotación antihoraria vista con y hacia abajo, como scipy.ndimage.rotate.
      const dx = x - cx1;
      const dy = y - cy1;
      const sx = c * dx - s * dy + cx0;
      const sy = s * dx + c * dy + cy0;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < -1 || y0 < -1 || x0 >= m.w || y0 >= m.h) continue;
      const fx = sx - x0;
      const fy = sy - y0;
      const px = (xx: number, yy: number) =>
        xx < 0 || yy < 0 || xx >= m.w || yy >= m.h
          ? relleno
          : m.d[yy * m.w + xx];
      out.d[y * w + x] =
        (1 - fy) * ((1 - fx) * px(x0, y0) + fx * px(x0 + 1, y0)) +
        fy * ((1 - fx) * px(x0, y0 + 1) + fx * px(x0 + 1, y0 + 1));
    }
  }
  return out;
}

/** Pega `src` centrado en (cx, cy) de `dst` quedándose con el máximo. */
export function pegarMaximo(dst: Mapa, src: Mapa, cx: number, cy: number) {
  const x0 = Math.round(cx - src.w / 2);
  const y0 = Math.round(cy - src.h / 2);
  for (let y = Math.max(0, -y0); y < Math.min(src.h, dst.h - y0); y++) {
    for (let x = Math.max(0, -x0); x < Math.min(src.w, dst.w - x0); x++) {
      const i = (y0 + y) * dst.w + x0 + x;
      const v = src.d[y * src.w + x];
      if (v > dst.d[i]) dst.d[i] = v;
    }
  }
}

/** Desplaza el mapa (dx, dy) píxeles con interpolación bilineal; lo que entra es 0. */
export function desplazar(m: Mapa, dx: number, dy: number): Mapa {
  const out = crearMapa(m.w, m.h);
  const ix = Math.floor(dx);
  const iy = Math.floor(dy);
  const fx = dx - ix;
  const fy = dy - iy;
  const px = (x: number, y: number) =>
    x < 0 || y < 0 || x >= m.w || y >= m.h ? 0 : m.d[y * m.w + x];
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const sx = x - ix;
      const sy = y - iy;
      out.d[y * m.w + x] =
        (1 - fy) * ((1 - fx) * px(sx, sy) + fx * px(sx - 1, sy)) +
        fy * ((1 - fx) * px(sx, sy - 1) + fx * px(sx - 1, sy - 1));
    }
  }
  return out;
}

/** Reduce por un factor entero promediando bloques. */
export function reducir(m: Mapa, f: number): Mapa {
  const w = Math.floor(m.w / f);
  const h = Math.floor(m.h / f);
  const out = crearMapa(w, h);
  const inv = 1 / (f * f);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) {
        const fila = (y * f + j) * m.w + x * f;
        for (let i = 0; i < f; i++) s += m.d[fila + i];
      }
      out.d[y * w + x] = s * inv;
    }
  }
  return out;
}
