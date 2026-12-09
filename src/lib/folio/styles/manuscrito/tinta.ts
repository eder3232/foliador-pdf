// Raster de la tinta: cada píxel toma el atributo de la muestra más cercana de su trozo de
// trazo (sin costuras), los cruces suman densidad y el resultado se convierte en alfa para
// pintar con Multiply. Portado de `rasterize` del laboratorio 03, sin EDT.
import type { Azar } from "../../azar";
import { crearMapa, desenfocar, ruidoValor, smoothstep } from "../../raster";
import { PASO_MM, type TrazoFisico } from "./lapicero";
import { suavizar } from "./ruido";

export const PPP = 300;
export const SOBREMUESTREO = 3;
const PX_POR_MM = (PPP / 25.4) * SOBREMUESTREO;
const PT_POR_MM = 72 / 25.4;
/** Aire alrededor de la tinta, en mm. */
const MARGEN_MM = 0.3;
/** Densidad que alcanza el color plano: por encima (cruces, gotas) se satura. */
const DENSIDAD_MAXIMA = 1.6;

export const TINTAS_LAPICERO = {
  azul: [30, 45, 140],
  negro: [38, 38, 44],
  rojo: [165, 32, 38],
} as const satisfies Record<string, readonly [number, number, number]>;
export type TintaLapicero = keyof typeof TINTAS_LAPICERO;

export interface ImagenManuscrita {
  /** Caja de la tinta, en puntos; la imagen está centrada en ella. */
  ancho: number;
  alto: number;
  w: number;
  h: number;
  anchoImagen: number;
  altoImagen: number;
  alfa: Uint8Array;
  color: readonly [number, number, number];
}

export function rasterizarTinta(
  trazos: TrazoFisico[],
  tinta: TintaLapicero,
  r: Azar,
): ImagenManuscrita {
  // Caja de la tinta (mm), con el ancho del trazo.
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of trazos) {
    for (let k = 0; k < t.x.length; k++) {
      const h = t.ancho[k] / 2;
      x0 = Math.min(x0, t.x[k] - h);
      x1 = Math.max(x1, t.x[k] + h);
      y0 = Math.min(y0, t.y[k] - h);
      y1 = Math.max(y1, t.y[k] + h);
    }
  }
  const px = PX_POR_MM;
  const multiplo = (n: number) => Math.ceil(n / SOBREMUESTREO) * SOBREMUESTREO;
  const W = multiplo((x1 - x0 + 2 * MARGEN_MM) * px);
  const H = multiplo((y1 - y0 + 2 * MARGEN_MM) * px);
  // Lienzo centrado en la caja de la tinta.
  const ox = (x0 + x1) / 2 - W / px / 2;
  const oy = (y0 + y1) / 2 - H / px / 2;

  const D = crearMapa(W, H);
  // Grano del papel: picos donde la bolita no deposita.
  const g1 = ruidoValor(W, H, 1.5, r, 1);
  const g2 = ruidoValor(W, H, 6, r, 1);
  const aa = 0.83;
  const trozo = Math.floor(1.1 / PASO_MM);

  for (const t of trazos) {
    const n = t.x.length;
    const Px = Float64Array.from(t.x, (v) => (v - ox) * px);
    const Py = Float64Array.from(t.y, (v) => (v - oy) * px);
    const media = Float64Array.from(t.ancho, (v) => (v * px) / 2);
    // Perfil lateral de estrías, propio del trazo.
    let lateral = suavizar(
      Float64Array.from({ length: 200 }, () => r()),
      1.3,
    );
    const [lmin, lmax] = [Math.min(...lateral), Math.max(...lateral)];
    lateral = lateral.map((v) => (v - lmin) / (lmax - lmin + 1e-9));

    for (let a = 0; a < n - 1; a += trozo) {
      const b = Math.min(a + trozo, n - 1);
      let mh = 0;
      let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = a; k <= b; k++) {
        mh = Math.max(mh, media[k]);
        bx0 = Math.min(bx0, Px[k]);
        bx1 = Math.max(bx1, Px[k]);
        by0 = Math.min(by0, Py[k]);
        by1 = Math.max(by1, Py[k]);
      }
      const m = Math.ceil(mh + 3);
      const xs = Math.max(0, Math.floor(bx0) - m);
      const xe = Math.min(W, Math.ceil(bx1) + m + 1);
      const ys = Math.max(0, Math.floor(by0) - m);
      const ye = Math.min(H, Math.ceil(by1) + m + 1);
      for (let Y = ys; Y < ye; Y++) {
        for (let X = xs; X < xe; X++) {
          const cx = X + 0.5;
          const cy = Y + 0.5;
          // Muestra más cercana del trozo.
          let j = a;
          let d2 = Infinity;
          for (let k = a; k <= b; k++) {
            const e = (cx - Px[k]) ** 2 + (cy - Py[k]) ** 2;
            if (e < d2) {
              d2 = e;
              j = k;
            }
          }
          const hw = Math.max(media[j], 1e-3);
          const d = Math.sqrt(d2);
          const cob = Math.min(1, Math.max(0, (hw - d) / aa + 0.5));
          if (cob <= 0) continue;
          const vx = cx - Px[j];
          const vy = cy - Py[j];
          const along = vx * t.tx[j] + vy * t.ty[j];
          // Cada píxel pertenece a UN trozo, según la longitud de arco de su proyección.
          const sproj = t.s[j] + along / px;
          if (a > 0 && sproj < t.s[a]) continue;
          if (b < n - 1 && sproj >= t.s[b]) continue;
          const lat = t.tx[j] * vy - t.ty[j] * vx;
          const rr = Math.min(1, d / hw);
          const borde = 0.84 + 0.26 * Math.exp(-(((rr - 0.78) / 0.17) ** 2)); // surco
          const li = Math.min(
            199,
            Math.max(0, (lat / hw + 1) * 0.5 * 40 + t.s[j] * 3),
          );
          const l0 = Math.floor(li);
          const lf = li - l0;
          const est =
            lateral[l0] * (1 - lf) + lateral[Math.min(199, l0 + 1)] * lf;
          const i = Y * W + X;
          const gm = smoothstep(0.9, 2.2, g1.d[i] + 0.3 * g2.d[i]);
          const banda = Math.exp(
            -0.5 * ((lat / hw - t.saltoCentro[j]) / t.saltoAncho[j]) ** 2,
          );
          D.d[i] +=
            cob *
            t.densidad[j] *
            (1 - (1 - t.salto[j]) * banda) *
            borde *
            (1 - t.estrias[j] * est) *
            (1 - t.grano[j] * gm);
        }
      }
    }
  }

  // Leve difusión en las fibras del papel; luego Beer-Lambert y reducción a 300 ppp.
  const Dd = desenfocar(D, 0.53);
  const base = TINTAS_LAPICERO[tinta];
  const rgb = base.map((c) =>
    Math.min(255, Math.max(1, c * (1 + r.normal(0, 0.03)))),
  ); // varía por página
  const k = rgb.map((c) => -Math.log(c / 255));
  const lum = [0.3, 0.59, 0.11];
  const transm = (d: number) =>
    lum[0] * Math.exp(-d * k[0]) +
    lum[1] * Math.exp(-d * k[1]) +
    lum[2] * Math.exp(-d * k[2]);
  const tMin = transm(DENSIDAD_MAXIMA);
  const w = W / SOBREMUESTREO;
  const h = H / SOBREMUESTREO;
  const alfa = new Uint8Array(w * h);
  const S = SOBREMUESTREO;
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      let tm = 0;
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++)
          tm += transm(Dd.d[(yy * S + j) * W + xx * S + i]);
      }
      tm /= S * S;
      const a = (1 - tm) / (1 - tMin);
      alfa[yy * w + xx] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }
  const color = k.map((kc) =>
    Math.round(255 * Math.exp(-kc * DENSIDAD_MAXIMA)),
  ) as [number, number, number];
  return {
    ancho: (x1 - x0) * PT_POR_MM,
    alto: (y1 - y0) * PT_POR_MM,
    w,
    h,
    anchoImagen: (w * 72) / PPP,
    altoImagen: (h * 72) / PPP,
    alfa,
    color,
  };
}
