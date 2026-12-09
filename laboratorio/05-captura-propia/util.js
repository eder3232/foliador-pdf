/*
 * util.js — utilidades comunes del laboratorio 05.
 *
 * Sin módulos ES a propósito: todo cuelga del espacio de nombres global `FL`
 * para que la página funcione también abierta con file:// (los módulos ES no
 * cargan desde file:// en Chrome). Este archivo no toca el DOM, así que también
 * se puede cargar en Node para pruebas.
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL || (raiz.FL = {});

  /** PRNG mulberry32: rápido, determinista, 32 bits. Devuelve números en [0,1). */
  function mulberry32(semilla) {
    let a = semilla >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Generador aleatorio con semilla y helpers (uniforme, normal, elegir...). */
  function crearRng(semilla) {
    const r = mulberry32(semilla);
    return {
      next: r,
      uniforme: (a, b) => a + (b - a) * r(),
      /** Normal por Box-Muller. */
      normal(media, desv) {
        let u = r();
        if (u < 1e-12) u = 1e-12;
        const v = r();
        const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
        return (media || 0) + (desv === undefined ? 1 : desv) * z;
      },
      entero: (n) => Math.floor(r() * n),
      elegir: (arr) => arr[Math.floor(r() * arr.length)],
      azar: (p) => r() < p,
    };
  }

  /** Mezcla varios enteros en una semilla de 32 bits (hash tipo FNV + avalancha). */
  function mezclar(...ns) {
    let h = 0x811c9dc5;
    for (const n of ns) {
      h ^= n | 0;
      h = Math.imul(h, 0x01000193);
      h ^= h >>> 15;
      h = Math.imul(h, 0x2c1b3c6d);
      h ^= h >>> 12;
    }
    return h >>> 0;
  }

  /** Hash 2D de enteros → [0,1). Base del ruido de valor. */
  function hash2(ix, iy, s) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  /** Ruido de valor 2D con interpolación suave (rango [0,1]). */
  function ruido(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s);
    const c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function smoothstep(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function mediana(arr) {
    if (!arr.length) return NaN;
    const s = arr.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /** Caja envolvente de una lista de trazos [[{x,y},...],...]. */
  function caja(trazos) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const tr of trazos) for (const p of tr) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  /** Remuestrea una polilínea {x,y,...} a paso constante de arco (solo x,y). */
  function remuestrearXY(pts, paso) {
    const out = [{ x: pts[0].x, y: pts[0].y }];
    let resto = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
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
    const u = pts[pts.length - 1];
    const q = out[out.length - 1];
    if (Math.hypot(u.x - q.x, u.y - q.y) > paso * 0.3) out.push({ x: u.x, y: u.y });
    return out;
  }

  /** Suavizado binomial [1,2,1] repetido `pasadas` veces; extremos fijos. */
  function suavizarXY(pts, pasadas) {
    let a = pts;
    for (let k = 0; k < pasadas; k++) {
      const b = a.map((p) => Object.assign({}, p));
      for (let i = 1; i < a.length - 1; i++) {
        b[i].x = (a[i - 1].x + 2 * a[i].x + a[i + 1].x) / 4;
        b[i].y = (a[i - 1].y + 2 * a[i].y + a[i + 1].y) / 4;
      }
      a = b;
    }
    return a;
  }

  FL.util = {
    mulberry32, crearRng, mezclar, hash2, ruido, clamp, lerp, smoothstep, mediana,
    caja, remuestrearXY, suavizarXY,
  };
})(typeof window !== 'undefined' ? window : globalThis);
