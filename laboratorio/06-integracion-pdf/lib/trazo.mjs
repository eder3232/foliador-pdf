// Generador SINTETICO de folios "manuscritos con lapicero" como contornos rellenos.
// No pretende verse bonito (eso es de otro experimento): reproduce la CARGA que
// tendra el PDF: cada digito = 1 trazo de 30-60 puntos; cada tramo entre dos
// puntos es un cuadrilatero relleno con su propia opacidad (ancho y opacidad
// variables a lo largo del trazo, como la presion de un boligrafo).

/** PRNG determinista (mulberry32) para que cada pagina sea reproducible. */
export function prng(semilla) {
  let a = semilla >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Esqueletos de los digitos en caja unitaria (x 0..1 a la derecha, y 0..1 hacia ABAJO)
const ESQ = {
  0: Array.from({ length: 14 }, (_, i) => {
    const a = (-100 + (i * 370) / 13) * (Math.PI / 180);
    return [0.5 + 0.42 * Math.cos(a), 0.5 + 0.48 * Math.sin(a)];
  }),
  1: [[0.25, 0.25], [0.55, 0.03], [0.55, 0.5], [0.56, 0.98]],
  2: [[0.12, 0.25], [0.3, 0.05], [0.65, 0.05], [0.85, 0.25], [0.8, 0.45], [0.1, 0.95], [0.9, 0.95]],
  3: [[0.15, 0.12], [0.5, 0.02], [0.82, 0.2], [0.7, 0.42], [0.4, 0.48], [0.75, 0.55], [0.88, 0.78], [0.55, 0.98], [0.12, 0.88]],
  4: [[0.65, 0.98], [0.65, 0.02], [0.08, 0.7], [0.92, 0.7]],
  5: [[0.85, 0.03], [0.2, 0.03], [0.15, 0.45], [0.55, 0.4], [0.85, 0.6], [0.8, 0.88], [0.45, 0.98], [0.1, 0.88]],
  6: [[0.75, 0.05], [0.35, 0.25], [0.12, 0.65], [0.3, 0.95], [0.7, 0.95], [0.85, 0.7], [0.6, 0.5], [0.3, 0.55], [0.15, 0.7]],
  7: [[0.1, 0.05], [0.9, 0.05], [0.45, 0.98]],
  8: [[0.55, 0.48], [0.2, 0.3], [0.3, 0.05], [0.7, 0.05], [0.8, 0.3], [0.2, 0.7], [0.3, 0.95], [0.7, 0.95], [0.85, 0.7], [0.55, 0.48]],
  9: [[0.85, 0.35], [0.6, 0.5], [0.25, 0.45], [0.15, 0.2], [0.45, 0.03], [0.8, 0.15], [0.85, 0.4], [0.75, 0.98]],
};

/** Catmull-Rom: remuestrea el esqueleto a n puntos suaves. */
function suavizar(p, n) {
  const out = [];
  const seg = p.length - 1;
  for (let k = 0; k < n; k++) {
    const t = (k / (n - 1)) * seg;
    const i = Math.min(Math.floor(t), seg - 1);
    const u = t - i;
    const p0 = p[Math.max(i - 1, 0)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(i + 2, seg)];
    const f = (a, b, c, d) =>
      0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

/**
 * Genera los segmentos de un folio.
 * @param {string} texto   p.ej. "123"
 * @param {number} semilla variacion por pagina
 * @param {object} o       alto (pt) del digito, ancho base del trazo (pt)
 * @returns {{pts:number[][], op:number}[]} cuadrilateros en coordenadas PDF (y hacia ARRIBA),
 *          origen = esquina inferior izquierda del folio.
 */
export function segmentosFolio(texto, semilla = 1, o = {}) {
  const alto = o.alto ?? 22; // ~7.8 mm
  const anchoBase = o.anchoBase ?? 1.1; // ~0.4 mm, como un lapicero de 0.7-1.0
  const r = prng(semilla);
  const segs = [];
  let x0 = 0;
  for (const ch of texto) {
    const esq = ESQ[ch].map(([x, y]) => [x + (r() - 0.5) * 0.06, y + (r() - 0.5) * 0.06]);
    const n = 30 + Math.floor(r() * 31); // 30..60 puntos por trazo
    const pts = suavizar(esq, n).map(([x, y]) => [x0 + x * alto * 0.62, (1 - y) * alto]);
    const inclin = 0.18; // cursiva leve
    for (const p of pts) p[0] += p[1] * inclin;
    // ancho y opacidad por punto: presion = arranque fino, centro grueso, final fino + ruido
    const w = pts.map((_, i) => {
      const t = i / (pts.length - 1);
      return anchoBase * (0.55 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + (r() - 0.5) * 0.25);
    });
    const izq = [], der = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const L = Math.hypot(dx, dy) || 1;
      dx /= L; dy /= L;
      const h = w[i] / 2;
      izq.push([pts[i][0] - dy * h, pts[i][1] + dx * h]);
      der.push([pts[i][0] + dy * h, pts[i][1] - dx * h]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const t = i / (pts.length - 2);
      const op = Math.min(1, Math.max(0.35, 0.62 + 0.28 * Math.sin(Math.PI * t) + (r() - 0.5) * 0.18));
      segs.push({ pts: [izq[i], izq[i + 1], der[i + 1], der[i]], op });
    }
    x0 += alto * 0.62 + alto * 0.12;
  }
  return segs;
}

/** Ancho aproximado del folio (pt) para posicionarlo. */
export const anchoFolio = (texto, alto = 22) => texto.length * alto * 0.74 + alto * 0.18;

/** Path SVG (y hacia abajo, como espera drawSvgPath de pdf-lib) de un cuadrilatero. */
export function svgDeSegmento(s) {
  const [a, b, c, d] = s.pts;
  const f = (p) => `${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`;
  return `M${f(a)}L${f(b)}L${f(c)}L${f(d)}Z`;
}

/** Operadores PDF crudos (y hacia arriba) de un cuadrilatero: "x y m x y l ... h f". */
export function opsDeSegmento(s, dx = 0, dy = 0, dec = 2) {
  const [a, b, c, d] = s.pts;
  const f = (p) => `${+(p[0] + dx).toFixed(dec)} ${+(p[1] + dy).toFixed(dec)}`;
  return `${f(a)} m ${f(b)} l ${f(c)} l ${f(d)} l h f`;
}
