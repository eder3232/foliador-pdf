/*
 * sintesis.js — arma folios (p. ej. "127") a partir de las muestras del perfil.
 *
 * Para cada folio de un rango:
 *   - elige UNA muestra real por dígito (evitando repetir la misma muestra en la
 *     misma posición que el folio anterior y dentro del mismo folio);
 *   - le aplica una deformación suave y correlacionada (campo senoidal de baja
 *     frecuencia, igual para todo el número + uno pequeño propio del dígito),
 *     más escala/rotación/inclinación/línea base/espaciado aleatorios;
 *   - aplica una DERIVA lenta entre páginas (proceso de Ornstein-Uhlenbeck sobre
 *     tamaño, rotación, inclinación, posición, velocidad, tinta, grosor, color):
 *     folios vecinos se parecen entre sí más que folios lejanos, como cuando una
 *     persona folia un expediente de corrido;
 *   - conserva el TIEMPO real de cada punto (escalado por un factor de velocidad)
 *     para que el bolígrafo decida grosor/opacidad/saltos según la velocidad real.
 * El resultado son trazos en milímetros, en coordenadas de la "esquina de página".
 * No toca el DOM (se puede probar en Node).
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL;
  const U = FL.util;

  /** Suavizado (σ en alturas) que el bolígrafo aplica según el dispositivo de captura. */
  const SIGMA = { pen: 0.006, touch: 0.012, mouse: 0.022 };

  /** Detecta esquinas (giros > ~63°) en una polilínea remuestreada. */
  function detectarEsquinas(pts) {
    const n = pts.length, ang = new Float64Array(n), esq = [];
    for (let i = 3; i < n - 3; i++) {
      const ax = pts[i].x - pts[i - 3].x, ay = pts[i].y - pts[i - 3].y;
      const bx = pts[i + 3].x - pts[i].x, by = pts[i + 3].y - pts[i].y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la && lb) ang[i] = Math.acos(U.clamp((ax * bx + ay * by) / (la * lb), -1, 1));
    }
    for (let i = 3; i < n - 3; i++) {
      if (ang[i] > 1.1 && ang[i] >= ang[i - 1] && ang[i] >= ang[i + 1] && ang[i] >= ang[i - 2] && ang[i] >= ang[i + 2]) esq.push(i);
    }
    return esq;
  }

  /**
   * Mitigación para MOUSE: el tiempo real de un mouse no se parece al de una mano
   * con bolígrafo (es lento y a tirones). Se conserva la FORMA (suavizada) y se
   * reconstruye el tiempo con la ley de potencia 2/3.
   */
  function retemporizar(m, rng) {
    const trazos = [];
    let tBase = 0;
    for (const tr of m.trazos) {
      if (tr.length < 2) { trazos.push(tr.map((p) => ({ x: p.x, y: p.y, t: tBase, p: -1 }))); tBase += 200; continue; }
      let pts = U.remuestrearXY(tr, 0.01);
      if (pts.length < 2) pts = tr.map((p) => ({ x: p.x, y: p.y }));
      pts = U.suavizarXY(pts, 8);
      const tm = FL.Demo.temporizar(pts, detectarEsquinas(pts), rng, { K: 10.5 });
      const nuevo = tm.map((p) => ({ x: p.x, y: p.y, t: p.t + tBase, p: -1 }));
      trazos.push(nuevo);
      tBase = nuevo[nuevo.length - 1].t + 200;
    }
    return { tipo: m.tipo, trazos };
  }

  /** Prepara las muestras del perfil: normaliza a altura 1 y borde izquierdo 0. */
  function prepararBanco(perfil, op) {
    const est = FL.Perfil.estadisticas(perfil);
    const H = est.alturaMediana;
    const banco = {};
    for (const d of FL.Perfil.DIGITOS) {
      banco[d] = [];
      perfil.muestras[d].forEach((m, i) => {
        if (!m) return;
        const mm = m.tipo === 'mouse' && op.retemporizarMouse !== false
          ? retemporizar(m, U.crearRng(U.mezclar(i, d.charCodeAt(0), 99)))
          : m;
        const c = U.caja(mm.trazos);
        // la línea base real del usuario se respeta, pero se limita a ±12 % de altura
        const fondo = c.maxY / H;
        const corr = U.clamp(fondo, -0.12, 0.12) - fondo;
        const trazos = mm.trazos.map((tr) => tr.map((p) => ({ x: (p.x - c.minX) / H, y: p.y / H + corr, t: p.t, p: p.p })));
        banco[d].push({ indice: i, tipo: m.tipo, trazos, ancho: c.w / H });
      });
    }
    return { banco, est };
  }

  /**
   * Crea un generador para el rango [op.desde, op.hasta].
   * op: { desde, hasta, semilla, alturaMM, anchoMM, espaciado, variacion,
   *       rotacionBase, margenDerMM, margenSupMM, anchoTileMM, respaldo, retemporizarMouse }
   */
  function crearGenerador(perfil, op) {
    const { banco, est } = prepararBanco(perfil, op);
    const faltantes = est.digitosVacios.slice();
    let presionRespaldo = 0.5;
    if (faltantes.length && op.respaldo) {
      const r = prepararBanco(op.respaldo, op);
      presionRespaldo = r.est.presionMediana;
      for (const d of faltantes) banco[d] = r.banco[d];
    }

    // --- deriva lenta entre páginas + elección de muestras (precalculado, determinista)
    const rng = U.crearRng(U.mezclar(op.semilla, 1));
    const N = Math.max(1, Math.min(20000, op.hasta - op.desde + 1));
    const SIG = { escala: 0.04, rot: 1.0, incl: 0.03, dx: 1.5, dy: 1.0, vel: 0.08, tinta: 0.05, ancho: 0.05, esp: 0.15, col: 1 };
    const RHO = 0.93; // correlación entre folios consecutivos
    const st = {};
    for (const k in SIG) st[k] = rng.normal(0, SIG[k]);
    const deriva = [], elecciones = [];
    const previo = {};
    for (let k = 0; k < N; k++) {
      for (const key in SIG) st[key] = st[key] * RHO + rng.normal(0, SIG[key] * Math.sqrt(1 - RHO * RHO));
      deriva.push(Object.assign({}, st));
      const cad = String(op.desde + k);
      const el = [], usados = {};
      for (let pos = 0; pos < cad.length; pos++) {
        const d = cad[pos], lista = banco[d] || [];
        if (!lista.length) { el.push(-1); continue; }
        const clave = (cad.length - pos) + ':' + d; // unidades/decenas/... + dígito
        let cands = lista.map((_, j) => j).filter((j) => j !== previo[clave] && !(usados[d] || []).includes(j));
        if (!cands.length) cands = lista.map((_, j) => j).filter((j) => j !== previo[clave]);
        if (!cands.length) cands = lista.map((_, j) => j);
        const j = rng.elegir(cands);
        el.push(j);
        previo[clave] = j;
        (usados[d] = usados[d] || []).push(j);
      }
      elecciones.push(el);
    }

    function folio(numero) {
      const k = numero - op.desde;
      if (k < 0 || k >= N) return null;
      const dr = deriva[k], el = elecciones[k];
      const r = U.crearRng(U.mezclar(op.semilla, numero, 7));
      const V = op.variacion;
      const cad = String(numero);

      // campo de deformación compartido por todo el número (correlacionado)
      const campo = {
        ax: r.normal(0, 0.015 * V), ay: r.normal(0, 0.015 * V),
        fx: r.uniforme(1.2, 3.0), fy: r.uniforme(1.5, 3.5),
        px: r.uniforme(0, 6.283), py: r.uniforme(0, 6.283),
      };

      const trazosN = [], usadas = [];
      let cursor = 0;
      for (let pos = 0; pos < cad.length; pos++) {
        const d = cad[pos], j = el[pos];
        if (j < 0) { cursor += 0.6; continue; }
        const mu = banco[d][j];
        usadas.push({ d, n: mu.indice + 1 });
        // variación propia del dígito
        const sc = 1 + r.normal(0, 0.035 * V);
        const scx = sc * (1 + r.normal(0, 0.03 * V));
        const rot = (r.normal(0, 1.5 * V) * Math.PI) / 180;
        const sh = r.normal(0, 0.03 * V);
        const dy = r.normal(0, 0.03 * V);
        const w = {
          ax: r.normal(0, 0.012 * V), ay: r.normal(0, 0.012 * V),
          fx: r.uniforme(2, 5), fy: r.uniforme(2, 5), px: r.uniforme(0, 6.283), py: r.uniforme(0, 6.283),
        };
        const cx = mu.ancho / 2, cy = -0.5;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        let minX = Infinity, maxX = -Infinity;
        const nuevos = mu.trazos.map((tr) => tr.map((p) => {
          const x = p.x + w.ax * Math.sin(w.fy * p.y + w.px);
          const y = p.y + w.ay * Math.sin(w.fx * p.x + w.py);
          let u = (x - cx) * scx;
          const v = (y - cy) * sc;
          u -= sh * v;
          const q = { x: u * cs - v * sn + cx, y: u * sn + v * cs + cy + dy, t: p.t, p: p.p };
          if (q.x < minX) minX = q.x;
          if (q.x > maxX) maxX = q.x;
          return q;
        }));
        const desp = cursor - minX;
        for (const pts of nuevos) {
          for (const q of pts) q.x += desp;
          trazosN.push({ pts, tipo: mu.tipo });
        }
        const gap = op.espaciado * (1 + dr.esp) * (1 + r.normal(0, 0.25 * V));
        cursor += maxX - minX + Math.max(-0.04, gap);
      }

      // transformación global del número (+ deriva) y paso a milímetros
      let minX = Infinity, maxX = -Infinity;
      for (const tr of trazosN) for (const q of tr.pts) { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; }
      const H = op.alturaMM * (1 + dr.escala) * (1 + r.normal(0, 0.02 * V));
      const rotG = (((op.rotacionBase ?? -1.0) + dr.rot + r.normal(0, 0.7 * V)) * Math.PI) / 180;
      const shG = dr.incl + r.normal(0, 0.02 * V);
      const cxG = (minX + maxX) / 2, cyG = -0.5;
      const cG = Math.cos(rotG), sG = Math.sin(rotG);
      const margenDer = op.margenDerMM + dr.dx + r.normal(0, 0.8);
      const baseY = op.margenSupMM + H + dr.dy + r.normal(0, 0.6);
      const sv = Math.max(0.6, (1 + dr.vel) * (1 + r.normal(0, 0.06))); // factor de velocidad
      const trazos = trazosN.map((tr) => ({
        tipo: tr.tipo,
        pts: tr.pts.map((q) => {
          const X = q.x + campo.ax * Math.sin(campo.fy * q.y + campo.px);
          const Y = q.y + campo.ay * Math.sin(campo.fx * q.x * 0.5 + campo.py);
          let u = X - cxG;
          const v = Y - cyG;
          u -= shG * v;
          return {
            x: (u * cG - v * sG + cxG - maxX) * H + (op.anchoTileMM - margenDer),
            y: (u * sG + v * cG + cyG) * H + baseY,
            t: q.t / sv,
            p: q.p,
          };
        }),
      }));

      const tinta = {
        color: [30 + dr.col * 2 + r.normal(0, 1), 45 + dr.col * 2.5 + r.normal(0, 1.5), 140 + dr.col * 5 + r.normal(0, 3)],
        intensidad: U.clamp(1 + dr.tinta + r.normal(0, 0.03), 0.82, 1.15),
        anchoMM: op.anchoMM * (1 + dr.ancho) * (1 + r.normal(0, 0.025)),
      };
      return {
        numero,
        semilla: U.mezclar(op.semilla, numero, 13),
        alturaMM: H,
        presionMediana: est.llenas ? est.presionMediana : presionRespaldo,
        trazos, tinta, muestras: usadas,
      };
    }

    return { folio, est, faltantes, N };
  }

  FL.Sintesis = { crearGenerador, retemporizar, detectarEsquinas, SIGMA };
})(typeof window !== 'undefined' ? window : globalThis);
