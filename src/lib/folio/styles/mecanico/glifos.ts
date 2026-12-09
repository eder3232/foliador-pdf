// Dígitos propios del numerador: líneas centrales (polilíneas) en unidades donde el alto
// del dígito vale 1 y la y crece hacia abajo. Grotesca condensada de rueda: trazo uniforme,
// 0 en superelipse, 4 cerrado, 1 con bandera y sin base. Portado del laboratorio 01.
import { crearMapa, desenfocar, smoothstep, type Mapa } from "../../raster";

/** Ancho del glifo respecto del alto. */
export const ANCHO_GLIFO = 0.5;
/** Grosor del trazo respecto del alto (≈ 0,55 mm con 4 mm de alto). */
export const TRAZO = 0.135;

type Punto = [number, number];
type Polilinea = Punto[];

function linspace(a: number, b: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

function arco(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
): Polilinea {
  const n = Math.max(10, Math.floor(Math.abs(a1 - a0) / 5));
  return linspace(a0, a1, n).map((g) => {
    const t = (g * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
}

/** Cierra un contorno solapando dos puntos para que la unión no deje muesca. */
const cerrar = (p: Polilinea): Polilinea => [...p, ...p.slice(1, 3)];

export function trazos(ch: string): Polilinea[] {
  const w = ANCHO_GLIFO;
  const a = TRAZO / 2;
  const [x0, x1, y0, y1] = [a, w - a, a, 1 - a];
  const cx = w / 2;
  const rx = (x1 - x0) / 2;
  switch (ch) {
    case "0": {
      const n = 2.7; // superelipse: rectángulo redondeado
      const p = linspace(0, 360, 90).map((g): Punto => {
        const t = (g * Math.PI) / 180;
        const c = Math.cos(t);
        const s = Math.sin(t);
        return [
          cx + rx * Math.sign(c) * Math.abs(c) ** (2 / n),
          0.5 + ((y1 - y0) / 2) * Math.sign(s) * Math.abs(s) ** (2 / n),
        ];
      });
      return [cerrar(p)];
    }
    case "1": {
      const xc = cx + 0.04;
      return [
        [
          [xc - 0.19, y0 + 0.17],
          [xc, y0],
          [xc, y1],
        ],
      ];
    }
    case "2": {
      const ry = 0.215;
      return [
        [...arco(cx, y0 + ry, rx, ry, 192, 380), [x0, y1], [x1 + 0.01, y1]],
      ];
    }
    case "3": {
      const ym = 0.465;
      const rt = (ym - y0) / 2;
      const rb = (y1 - ym) / 2;
      return [
        [
          ...arco(cx - 0.005, y0 + rt, rx * 0.9, rt, 205, 450),
          ...arco(cx, ym + rb, rx, rb, 270, 515),
        ],
        [
          [cx - 0.09, ym],
          [cx, ym],
        ],
      ];
    }
    case "4": {
      const xv = x1 - 0.07;
      const yb = 0.7;
      return [
        [
          [xv, y1],
          [xv, y0],
          [x0 - 0.005, yb],
          [x1 + 0.02, yb],
        ],
      ];
    }
    case "5": {
      const ry = (y1 - 0.39) / 2;
      const arc = arco(cx, 0.39 + ry, rx, ry, 228, 512);
      return [[[x1, y0], [x0 + 0.015, y0], ...arc]];
    }
    case "6": {
      const ry = (y1 - 0.4) / 2;
      const cyb = 0.4 + ry;
      return [
        cerrar(arco(cx, cyb, rx, ry, 0, 360)),
        arco(cx, cyb, rx, cyb - y0, 180, 298),
      ];
    }
    case "7":
      return [
        [
          [x0, y0],
          [x1, y0],
          [cx - 0.04, y1],
        ],
      ];
    case "8": {
      const ym = 0.47;
      const rt = (ym - y0) / 2;
      const rb = (y1 - ym) / 2;
      return [
        cerrar(arco(cx, y0 + rt, rx * 0.86, rt, 0, 360)),
        cerrar(arco(cx, ym + rb, rx, rb, 0, 360)),
      ];
    }
    case "9":
      return trazos("6").map((p) => p.map(([x, y]): Punto => [w - x, 1 - y]));
    default:
      throw new Error(`El numerador no tiene el carácter "${ch}"`);
  }
}

/**
 * Rasteriza el glifo con `alto` píxeles de alto: trazo de grosor uniforme con borde
 * suavizado y esquinas redondeadas (la goma moldeada no tiene aristas vivas).
 */
export function rasterizarGlifo(ch: string, alto: number): Mapa {
  const t = TRAZO * alto;
  const pad = Math.ceil(t * 1.5);
  const w = Math.ceil(ANCHO_GLIFO * alto + 2 * pad) + 1;
  const h = Math.ceil(alto + 2 * pad) + 1;
  const dist2 = new Float32Array(w * h).fill(Infinity);
  const r = t / 2 + 1;
  for (const poli of trazos(ch)) {
    for (let k = 0; k + 1 < poli.length; k++) {
      const ax = pad + poli[k][0] * alto;
      const ay = pad + poli[k][1] * alto;
      const bx = pad + poli[k + 1][0] * alto;
      const by = pad + poli[k + 1][1] * alto;
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy || 1e-9;
      const xMin = Math.max(0, Math.floor(Math.min(ax, bx) - r));
      const xMax = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r));
      const yMin = Math.max(0, Math.floor(Math.min(ay, by) - r));
      const yMax = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r));
      for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
          const px = x + 0.5 - ax;
          const py = y + 0.5 - ay;
          const u = Math.min(1, Math.max(0, (px * dx + py * dy) / l2));
          const ex = px - u * dx;
          const ey = py - u * dy;
          const d2 = ex * ex + ey * ey;
          const i = y * w + x;
          if (d2 < dist2[i]) dist2[i] = d2;
        }
      }
    }
  }
  const m = crearMapa(w, h);
  for (let i = 0; i < m.d.length; i++) {
    m.d[i] = Math.min(1, Math.max(0, t / 2 + 0.5 - Math.sqrt(dist2[i])));
  }
  const suave = desenfocar(m, 0.0058 * alto);
  for (let i = 0; i < suave.d.length; i++)
    suave.d[i] = smoothstep(0.35, 0.65, suave.d[i]);
  return suave;
}
