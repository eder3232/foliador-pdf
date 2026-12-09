/*
 * perfil.js — modelo del "perfil de letra" (las muestras manuscritas del usuario),
 * persistencia en localStorage y formato JSON de intercambio.
 *
 * Representación en memoria
 * -------------------------
 *   perfil = { formato, creado, actualizado, origen: 'usuario'|'demo',
 *              muestras: { '0': [muestra|null ×5], ..., '9': [...] } }
 *   muestra = { tipo: 'pen'|'touch'|'mouse', trazos: [ [punto, ...], ... ] }
 *   punto   = { x, y, t, p }
 *     x, y : en "unidades de guía" — 1 = distancia entre la línea base y la guía
 *            superior del recuadro de captura; y = 0 es la línea base, y < 0 es arriba.
 *     t    : milisegundos desde el inicio de la muestra (tiempo REAL del puntero).
 *     p    : presión 0..1 si el puntero era un lápiz; -1 si no había presión real.
 *
 * Formato JSON (compacto, enteros)
 * --------------------------------
 *   { "formato": "foliador-letra/1", ..., "muestras": { "7": [ { "tipo": "pen",
 *       "trazos": [ [x,y,t,p, x,y,t,p, ...], ... ] }, null, ... ] } }
 *   x, y en milésimas de unidad de guía; t en ms; p en milésimas (o -1).
 * Este archivo no toca el DOM salvo localStorage (protegido con try/catch).
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL;
  const U = FL.util;

  const FORMATO = 'foliador-letra/1';
  const CLAVE = 'foliador.letraPropia.v1';
  const POR_DIGITO = 5;
  const DIGITOS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

  function vacio() {
    const muestras = {};
    for (const d of DIGITOS) muestras[d] = new Array(POR_DIGITO).fill(null);
    const ahora = new Date().toISOString();
    return { formato: FORMATO, creado: ahora, actualizado: ahora, origen: 'usuario', muestras };
  }

  /** Muestra en memoria → forma compacta de enteros. */
  function compactarMuestra(m) {
    return {
      tipo: m.tipo,
      trazos: m.trazos.filter((tr) => tr.length).map((tr) => {
        const a = new Array(tr.length * 4);
        tr.forEach((p, i) => {
          a[i * 4] = Math.round(p.x * 1000);
          a[i * 4 + 1] = Math.round(p.y * 1000);
          a[i * 4 + 2] = Math.round(p.t);
          a[i * 4 + 3] = p.p < 0 ? -1 : Math.round(p.p * 1000);
        });
        return a;
      }),
    };
  }

  /** Forma compacta → muestra en memoria (valida y descarta basura). */
  function expandirMuestra(c) {
    if (!c || !Array.isArray(c.trazos)) return null;
    const trazos = [];
    for (const a of c.trazos) {
      if (!Array.isArray(a) || a.length < 4 || a.length % 4) continue;
      const tr = [];
      for (let i = 0; i < a.length; i += 4) {
        const x = +a[i] / 1000, y = +a[i + 1] / 1000, t = +a[i + 2], p = +a[i + 3];
        if (![x, y, t, p].every(Number.isFinite)) continue;
        tr.push({ x, y, t, p: p < 0 ? -1 : p / 1000 });
      }
      if (tr.length) trazos.push(tr);
    }
    if (!trazos.length) return null;
    return { tipo: ['pen', 'touch', 'mouse'].includes(c.tipo) ? c.tipo : 'mouse', trazos };
  }

  function aJSON(perfil) {
    const muestras = {};
    for (const d of DIGITOS) muestras[d] = perfil.muestras[d].map((m) => (m ? compactarMuestra(m) : null));
    return {
      formato: FORMATO,
      creado: perfil.creado,
      actualizado: perfil.actualizado,
      origen: perfil.origen || 'usuario',
      unidades: 'x,y: milésimas de la altura de guía (y=0 línea base, negativo hacia arriba); t: ms; p: presión ×1000 o -1',
      muestras,
    };
  }

  function deJSON(obj) {
    if (!obj || obj.formato !== FORMATO || !obj.muestras) throw new Error('El archivo no es un perfil de letra válido (' + FORMATO + ').');
    const p = vacio();
    p.creado = obj.creado || p.creado;
    p.actualizado = obj.actualizado || p.actualizado;
    p.origen = obj.origen || 'usuario';
    for (const d of DIGITOS) {
      const arr = Array.isArray(obj.muestras[d]) ? obj.muestras[d] : [];
      for (let i = 0; i < POR_DIGITO; i++) p.muestras[d][i] = expandirMuestra(arr[i]);
    }
    return p;
  }

  function guardar(perfil) {
    try {
      perfil.actualizado = new Date().toISOString();
      raiz.localStorage.setItem(CLAVE, JSON.stringify(aJSON(perfil)));
      return true;
    } catch (e) {
      return false;
    }
  }

  function cargar() {
    try {
      const s = raiz.localStorage.getItem(CLAVE);
      return s ? deJSON(JSON.parse(s)) : null;
    } catch (e) {
      return null;
    }
  }

  function borrarGuardado() {
    try { raiz.localStorage.removeItem(CLAVE); } catch (e) { /* sin almacenamiento */ }
  }

  /**
   * Estadísticas que usa la síntesis:
   *  - alturaMediana: altura típica de un dígito en unidades de guía (se usa para que
   *    "altura 5 mm" signifique 5 mm de dígito real, aunque el usuario escriba
   *    más grande o más chico que la guía).
   *  - presionMediana: para normalizar la presión del lápiz.
   */
  function estadisticas(perfil) {
    const alturas = [], presiones = [];
    const tipos = { pen: 0, touch: 0, mouse: 0 };
    let llenas = 0;
    for (const d of DIGITOS) for (const m of perfil.muestras[d]) {
      if (!m) continue;
      llenas++;
      tipos[m.tipo] = (tipos[m.tipo] || 0) + 1;
      alturas.push(U.caja(m.trazos).h);
      for (const tr of m.trazos) for (const q of tr) if (q.p > 0) presiones.push(q.p);
    }
    const tipoDominante = llenas ? Object.keys(tipos).sort((a, b) => tipos[b] - tipos[a])[0] : null;
    return {
      llenas,
      total: DIGITOS.length * POR_DIGITO,
      alturaMediana: U.mediana(alturas) || 1,
      presionMediana: U.mediana(presiones) || 0.5,
      tipos,
      tipoDominante,
      digitosVacios: DIGITOS.filter((d) => !perfil.muestras[d].some(Boolean)),
    };
  }

  FL.Perfil = {
    FORMATO, CLAVE, POR_DIGITO, DIGITOS,
    vacio, aJSON, deJSON, guardar, cargar, borrarGuardado, estadisticas,
    compactarMuestra, expandirMuestra,
  };
})(typeof window !== 'undefined' ? window : globalThis);
