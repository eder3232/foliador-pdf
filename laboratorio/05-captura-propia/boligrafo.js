/*
 * boligrafo.js — simula un bolígrafo de tinta azul sobre papel, en <canvas>.
 *
 * Entrada: trazos con puntos {x, y (mm), t (ms reales), p (presión o -1)}.
 * Pipeline por trazo (prepararTrazo):
 *   1. limpia duplicados, remuestrea a paso constante de arco (≈ ancho/6) y
 *      suaviza según el dispositivo (lápiz poco, dedo algo más, mouse bastante);
 *   2. calcula la VELOCIDAD real en "alturas de dígito por segundo" (invariante
 *      a la escala) usando los tiempos reales del puntero;
 *   3. "presión" efectiva: la real del lápiz (normalizada por la mediana del
 *      perfil) mezclada con una simulada por velocidad (rápido = menos presión);
 *   4. ancho (≈ 0,35–0,5 mm) y densidad de tinta según presión y velocidad;
 *   5. saltos de tinta: proceso de Poisson cuya tasa crece en tramos rápidos;
 *   6. afinamiento final (el bolígrafo se levanta), arranque y gota inicial.
 * Render (dibujarTrazo), en una capa por trazo:
 *   - COBERTURA: contorno de ancho variable (lado izquierdo + tapa + lado derecho
 *     + tapa, al estilo perfect-freehand) relleno opaco, más círculos en giros
 *     bruscos y gotas;
 *   - DENSIDAD: la línea central dibujada en gris = densidad local;
 *   - por píxel: alfa = cobertura × densidad × grano de papel; color ≈ rgb(30,45,140);
 *   - la capa se compone con 'multiply' (la tinta tiñe el papel; los cruces de
 *     trazos se oscurecen como en la realidad).
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL;
  const U = FL.util;

  // Lienzos de trabajo reutilizables (evita crear cientos de canvas).
  const trabajo = {};
  function lienzo(nombre, w, h) {
    let L = trabajo[nombre];
    if (!L) {
      const c = document.createElement('canvas');
      L = trabajo[nombre] = { c, ctx: c.getContext('2d', { willReadFrequently: true }) };
    }
    if (L.c.width < w || L.c.height < h) {
      L.c.width = Math.max(L.c.width, w);
      L.c.height = Math.max(L.c.height, h);
    }
    const ctx = L.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    return L;
  }

  /** Remuestreo por arco que interpola también t y p. */
  function remuestrear(pts, paso) {
    const out = [Object.assign({}, pts[0])];
    let resto = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg === 0) continue;
      let pos = paso - resto;
      while (pos <= seg) {
        const f = pos / seg;
        out.push({
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          t: a.t + (b.t - a.t) * f,
          p: a.p < 0 || b.p < 0 ? -1 : a.p + (b.p - a.p) * f,
        });
        pos += paso;
      }
      resto = seg - (pos - paso);
    }
    const u = pts[pts.length - 1], q = out[out.length - 1];
    if (Math.hypot(u.x - q.x, u.y - q.y) > paso * 0.3) out.push(Object.assign({}, u));
    return out;
  }

  /**
   * Convierte un trazo crudo en una lista de puntos con ancho (w, mm) y
   * densidad de tinta (d, 0..1), más gotas y giros bruscos.
   * o: { anchoMM, alturaMM, presionMediana, sigmaH, rng, intensidad, saltos }
   */
  function prepararTrazo(entrada, o) {
    const rng = o.rng;
    const W = o.anchoMM;
    const pts = [];
    for (const p of entrada) {
      const q = pts[pts.length - 1];
      if (q && Math.hypot(p.x - q.x, p.y - q.y) < 1e-4) continue;
      pts.push(p);
    }
    let largo = 0;
    for (let i = 1; i < pts.length; i++) largo += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const res = { pts: [], manchas: [], giros: [] };
    if (!pts.length) return res;
    if (pts.length < 2 || largo < W * 0.3) {
      // un punto: el bolígrafo solo tocó el papel
      const p = pts[0];
      res.pts.push({ x: p.x, y: p.y, w: W * 1.05, d: 1 });
      res.manchas.push({ x: p.x, y: p.y, r: W * 0.55, d: 1 });
      return res;
    }

    // 1) remuestreo + suavizado (σ en mm según dispositivo)
    const paso = U.clamp(W / 6, 0.02, 0.08);
    let r = remuestrear(pts, paso);
    const sigma = (o.sigmaH || 0.006) * o.alturaMM;
    const pasadas = Math.min(60, Math.round(Math.pow(sigma / paso / 0.7, 2)));
    r = U.suavizarXY(r, pasadas);
    const n = r.length;
    const s = new Float64Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(r[i].x - r[i - 1].x, r[i].y - r[i - 1].y);
    const L = s[n - 1];

    // 2) velocidad real (alturas/s) en una ventana de ±0,25 mm
    const a = Math.max(1, Math.round(0.25 / paso));
    const tiemposValidos = r[n - 1].t - r[0].t > 5;
    const vh = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (!tiemposValidos) { vh[i] = 7; continue; }
      const j0 = Math.max(0, i - a), j1 = Math.min(n - 1, i + a);
      const dt = Math.max(r[j1].t - r[j0].t, 1);
      vh[i] = ((s[j1] - s[j0]) / o.alturaMM) / (dt / 1000);
    }

    // 3–4) presión efectiva → ancho y densidad
    const pm = o.presionMediana || 0.5;
    const conPresion = r.every((p) => p.p >= 0) && r.some((p) => p.p > 0);
    const w = new Float64Array(n), d = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const fv = 1.1 - 0.55 * U.smoothstep(2, 16, vh[i]); // presión simulada por velocidad
      const f = conPresion ? U.clamp(0.6 * (r[i].p / pm) + 0.4 * fv, 0.25, 1.4) : fv;
      w[i] = W * (0.8 + 0.2 * f);
      d[i] = U.clamp(0.72 + 0.32 * f, 0.4, 1.05) * (1 - 0.25 * U.smoothstep(10, 24, vh[i]));
      if (vh[i] < 0.8) { w[i] *= 1.06; d[i] = Math.max(d[i], 1); } // la tinta se acumula al detenerse
    }
    // fluctuación lenta del flujo de tinta a lo largo del trazo
    const fase = rng.uniforme(0, 1000);
    for (let i = 0; i < n; i++) d[i] *= 0.9 + 0.12 * U.ruido(s[i] * 1.5 + fase, 0.5, 11);

    // 5) saltos de tinta (más probables en tramos rápidos)
    const factorSaltos = o.saltos === undefined ? 1 : o.saltos;
    // Dos tipos: "estría" (una línea clara a lo largo del trazo, cerca del centro:
    // la bolilla no se entinta del todo, típico del bolígrafo rápido) y "salto"
    // corto (tramo transversal casi sin tinta, poco frecuente).
    const sk = new Int8Array(n), spr = new Float64Array(n);
    let enSalto = 0, largoSalto = 1, prof = 1, lado = 0;
    for (let i = 1; i < n; i++) {
      const ds = s[i] - s[i - 1];
      if (enSalto > 0) {
        enSalto -= ds;
        // envolvente senoidal: el salto aparece y desaparece gradualmente
        const env = Math.sin(Math.PI * U.clamp(1 - enSalto / largoSalto, 0, 1));
        const k = 1 - (1 - prof) * env;
        if (lado) { sk[i] = lado; spr[i] = k; } else d[i] *= k;
        continue;
      }
      const lambda = (0.9 * U.smoothstep(8, 20, vh[i]) + 0.03) * factorSaltos; // por mm
      if (rng.next() < lambda * ds) {
        const estria = rng.azar(0.85);
        enSalto = largoSalto = estria ? rng.uniforme(0.4, 1.2) : rng.uniforme(0.1, 0.3);
        prof = estria ? rng.uniforme(0.35, 0.7) : rng.uniforme(0.3, 0.6);
        lado = estria ? (rng.azar(0.5) ? 1 : -1) : 0;
      }
    }

    // 6) afinamiento final (más largo si el levantamiento fue rápido) y arranque
    let vFin = 0;
    for (let i = Math.max(0, n - 6); i < n; i++) vFin += vh[i] / Math.min(6, n);
    const Lt = U.clamp(0.15 + 0.035 * vFin, 0.15, Math.max(0.15, Math.min(1.0, L * 0.3)));
    for (let i = 0; i < n; i++) {
      const dFin = L - s[i];
      if (dFin < Lt) {
        const k = dFin / Lt;
        w[i] *= 0.35 + 0.65 * Math.sqrt(k);
        d[i] *= 0.55 + 0.45 * k;
      }
      if (s[i] < 0.12) w[i] *= 0.88 + 0.12 * (s[i] / 0.12);
    }
    // gota al inicio: el bolígrafo deja un punto de tinta al apoyarse
    if (rng.azar(0.6)) {
      res.manchas.push({ x: r[0].x + rng.normal(0, W * 0.06), y: r[0].y + rng.normal(0, W * 0.06), r: W * rng.uniforme(0.5, 0.6), d: 1 });
    }
    // giros bruscos: se tapan con círculos (evita huecos del contorno) y pueden dejar gota
    for (let i = 2; i < n - 2; i++) {
      const ax = r[i].x - r[i - 2].x, ay = r[i].y - r[i - 2].y;
      const bx = r[i + 2].x - r[i].x, by = r[i + 2].y - r[i].y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (!la || !lb) continue;
      const ang = Math.acos(U.clamp((ax * bx + ay * by) / (la * lb), -1, 1));
      if (ang > 0.7) res.giros.push(i);
      if (ang > 1.7 && vh[i] < 3 && rng.azar(0.5)) res.manchas.push({ x: r[i].x, y: r[i].y, r: w[i] * 0.52, d: 1 });
    }
    const inten = o.intensidad || 1;
    res.pts = r.map((p, i) => ({ x: p.x, y: p.y, w: w[i], d: d[i] * inten, sk: sk[i], spr: spr[i] }));
    return res;
  }

  /** Contorno de ancho variable (polígono cerrado), estilo perfect-freehand. */
  function contorno(P) {
    const n = P.length;
    const nx = new Float64Array(n), ny = new Float64Array(n), tx = new Float64Array(n), ty = new Float64Array(n);
    let px = 0, py = -1, qx = 1, qy = 0;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      let ux = b.x - a.x, uy = b.y - a.y;
      const l = Math.hypot(ux, uy);
      if (l > 1e-9) { ux /= l; uy /= l; qx = ux; qy = uy; px = -uy; py = ux; }
      nx[i] = px; ny[i] = py; tx[i] = qx; ty[i] = qy;
    }
    const poly = [];
    for (let i = 0; i < n; i++) poly.push([P[i].x + nx[i] * P[i].w / 2, P[i].y + ny[i] * P[i].w / 2]);
    const e = n - 1, re = P[e].w / 2;
    for (let k = 1; k < 8; k++) { // tapa final (semicírculo hacia adelante)
      const f = (Math.PI * k) / 8, c = Math.cos(f), s = Math.sin(f);
      poly.push([P[e].x + re * (c * nx[e] + s * tx[e]), P[e].y + re * (c * ny[e] + s * ty[e])]);
    }
    for (let i = n - 1; i >= 0; i--) poly.push([P[i].x - nx[i] * P[i].w / 2, P[i].y - ny[i] * P[i].w / 2]);
    const r0 = P[0].w / 2;
    for (let k = 1; k < 8; k++) { // tapa inicial (semicírculo hacia atrás)
      const f = (Math.PI * k) / 8, c = Math.cos(f), s = Math.sin(f);
      poly.push([P[0].x + r0 * (-c * nx[0] - s * tx[0]), P[0].y + r0 * (-c * ny[0] - s * ty[0])]);
    }
    return poly;
  }

  /**
   * Dibuja un trazo preparado en `ctx` (coordenadas de píxel de dispositivo).
   * o: { pxPorMM, ox, oy (px del origen mm), color [r,g,b], modo, semillaPapel, desenfoque (px) }
   */
  function dibujarTrazo(ctx, prep, o) {
    const P = prep.pts;
    if (!P.length) return;
    const S = o.pxPorMM, ox = o.ox || 0, oy = o.oy || 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxW = 0;
    for (const p of P) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.w > maxW) maxW = p.w;
    }
    for (const m of prep.manchas) maxW = Math.max(maxW, m.r * 2);
    const margen = maxW * S + 3;
    const x0 = Math.floor(minX * S + ox - margen), y0 = Math.floor(minY * S + oy - margen);
    const x1 = Math.ceil(maxX * S + ox + margen), y1 = Math.ceil(maxY * S + oy + margen);
    const Wp = x1 - x0, Hp = y1 - y0;
    if (Wp <= 0 || Hp <= 0 || Wp * Hp > 16e6) return;
    const X = (x) => x * S + ox - x0, Y = (y) => y * S + oy - y0;

    // --- cobertura (forma del trazo), opaca
    const C = lienzo('C', Wp, Hp), cc = C.ctx;
    cc.fillStyle = '#000';
    if (P.length > 1) {
      const poly = contorno(P);
      cc.beginPath();
      poly.forEach((q, i) => (i ? cc.lineTo(X(q[0]), Y(q[1])) : cc.moveTo(X(q[0]), Y(q[1]))));
      cc.closePath();
      cc.fill('nonzero');
    }
    cc.beginPath();
    const circulo = (x, y, r) => { cc.moveTo(X(x) + r * S, Y(y)); cc.arc(X(x), Y(y), r * S, 0, Math.PI * 2); };
    for (const i of prep.giros) circulo(P[i].x, P[i].y, P[i].w / 2);
    if (P.length === 1) circulo(P[0].x, P[0].y, P[0].w / 2);
    for (const m of prep.manchas) circulo(m.x, m.y, m.r);
    cc.fill('nonzero');

    // --- densidad de tinta a lo largo del trazo (gris = densidad)
    const D = lienzo('D', Wp, Hp), dc = D.ctx;
    const gris = (v) => { const g = Math.round(U.clamp(v, 0, 1) * 255); return 'rgb(' + g + ',' + g + ',' + g + ')'; };
    dc.lineJoin = 'round';
    // pasada 1 con tapas redondas (cubre todo), pasada 2 con tapas planas (respeta los saltos)
    for (const tapa of ['round', 'butt']) {
      dc.lineCap = tapa;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i];
        dc.strokeStyle = gris((a.d + b.d) / 2);
        dc.lineWidth = Math.max(a.w, b.w) * S * 1.8 + 2;
        dc.beginPath();
        dc.moveTo(X(a.x), Y(a.y));
        dc.lineTo(X(b.x), Y(b.y));
        dc.stroke();
      }
    }
    // pasada 3: estrías = línea fina más clara a lo largo del trazo, algo descentrada
    dc.lineCap = 'butt';
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i];
      if (!a.sk || a.sk !== b.sk) continue;
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = (-(b.y - a.y) / l) * a.sk * a.w * 0.12, ny = ((b.x - a.x) / l) * a.sk * a.w * 0.12;
      dc.strokeStyle = gris(a.spr * a.d);
      dc.lineWidth = Math.max(0.7, a.w * S * 0.2);
      dc.beginPath();
      dc.moveTo(X(a.x + nx), Y(a.y + ny));
      dc.lineTo(X(b.x + nx), Y(b.y + ny));
      dc.stroke();
    }
    dc.fillStyle = '#fff';
    for (const m of prep.manchas) { dc.beginPath(); dc.arc(X(m.x), Y(m.y), m.r * S * 0.9, 0, Math.PI * 2); dc.fill(); }
    if (P.length === 1) { dc.beginPath(); dc.arc(X(P[0].x), Y(P[0].y), P[0].w * S, 0, Math.PI * 2); dc.fill(); }

    // --- composición por píxel: alfa = cobertura × densidad × grano del papel
    const cDat = cc.getImageData(0, 0, Wp, Hp).data;
    const dDat = dc.getImageData(0, 0, Wp, Hp).data;
    const Lz = lienzo('L', Wp, Hp);
    const img = Lz.ctx.createImageData(Wp, Hp);
    const out = img.data;
    const col = o.color || [30, 45, 140];
    const celda = Math.max(0.06, 1.15 / S); // grano ≈ 0,06 mm (o 1 px si la escala es chica)
    const fq = 1 / celda;
    const sem = o.semillaPapel | 0;
    for (let y = 0; y < Hp; y++) {
      for (let x = 0; x < Wp; x++) {
        const k = (y * Wp + x) * 4;
        const cov = cDat[k + 3];
        if (!cov) continue;
        const dd = Math.min(1, dDat[k] / 255);
        const gx = (x0 + x) / S, gy = (y0 + y) / S;
        const nf = U.ruido(gx * fq, gy * fq, sem);
        const nc = U.ruido(gx * 2.2, gy * 2.2, sem + 7);
        // el papel tiene "valles" donde la bolilla deposita menos tinta (más visibles en trazos rápidos)
        const hueco = U.smoothstep(0.66, 0.95, nf) * (0.15 + 0.6 * (1 - dd));
        const al = (cov / 255) * dd * (1 - hueco) * (0.9 + 0.1 * nc) * 0.95;
        if (al <= 0.003) continue;
        out[k] = col[0] * (1.12 - 0.22 * dd);
        out[k + 1] = col[1] * (1.12 - 0.22 * dd);
        out[k + 2] = col[2] * (1.06 - 0.12 * dd);
        out[k + 3] = al * 255;
      }
    }
    Lz.ctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = o.modo || 'multiply';
    // desenfoque leve de escáner (opcional)
    if (o.desenfoque > 0.05) ctx.filter = 'blur(' + o.desenfoque.toFixed(2) + 'px)';
    ctx.drawImage(Lz.c, 0, 0, Wp, Hp, x0, y0, Wp, Hp);
    ctx.restore();
  }

  /** Dibuja un folio completo generado por FL.Sintesis. */
  function dibujarFolio(ctx, folio, o) {
    const rng = U.crearRng(U.mezclar(folio.semilla, 77));
    for (const tr of folio.trazos) {
      const prep = prepararTrazo(tr.pts, {
        anchoMM: folio.tinta.anchoMM,
        alturaMM: folio.alturaMM,
        presionMediana: folio.presionMediana,
        sigmaH: FL.Sintesis.SIGMA[tr.tipo] || 0.006,
        rng,
        intensidad: folio.tinta.intensidad,
        saltos: o.saltos,
      });
      dibujarTrazo(ctx, prep, {
        pxPorMM: o.pxPorMM, ox: o.ox || 0, oy: o.oy || 0,
        color: folio.tinta.color, modo: o.modo, semillaPapel: o.semillaPapel, desenfoque: o.desenfoque,
      });
    }
  }

  /**
   * Dibuja una muestra (unidades de guía) como tinta, para la vista previa de la
   * captura. o: { pxPorMM, ox, oy, alturaMM, anchoMM, presionMediana }
   */
  function dibujarMuestra(ctx, m, o) {
    const rng = U.crearRng(12345);
    for (const tr of m.trazos) {
      const pts = tr.map((p) => ({ x: p.x * o.alturaMM, y: p.y * o.alturaMM, t: p.t, p: p.p }));
      const prep = prepararTrazo(pts, {
        anchoMM: o.anchoMM, alturaMM: o.alturaMM, presionMediana: o.presionMediana,
        sigmaH: FL.Sintesis.SIGMA[m.tipo] || 0.006, rng, intensidad: 1, saltos: 1,
      });
      dibujarTrazo(ctx, prep, { pxPorMM: o.pxPorMM, ox: o.ox, oy: o.oy, color: [30, 45, 140], modo: 'multiply', semillaPapel: 3 });
    }
  }

  FL.Boligrafo = { prepararTrazo, contorno, dibujarTrazo, dibujarFolio, dibujarMuestra };
})(typeof window !== 'undefined' ? window : globalThis);
