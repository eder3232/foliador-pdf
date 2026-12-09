/*
 * demo.js — genera un perfil de letra SINTÉTICO para probar la síntesis sin escribir.
 *
 * Cada dígito se define como un "esqueleto" de puntos de control (en unidades de
 * guía: línea base y=0, guía superior y=-1). Para cada muestra:
 *   1. se perturban los puntos de control con ruido correlacionado + escala,
 *      inclinación y desplazamiento propios de la muestra;
 *   2. se interpola con Catmull-Rom (las esquinas marcadas con 'c' quedan agudas);
 *   3. se le asigna TIEMPO con la ley de potencia 2/3 del movimiento humano
 *      (v = K · curvatura^(-1/3)), frenando en esquinas y en los extremos;
 *   4. se muestrea a 120 Hz como un lápiz real y se le asigna presión.
 * El resultado pasa por el mismo formato compacto que una captura real, así que
 * el resto del sistema no distingue demo de letra real.
 *
 * `temporizar` también se reutiliza para "re-temporizar" muestras hechas con mouse
 * (cuyo tiempo real es el de una mano arrastrando un mouse, no el de un bolígrafo).
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL;
  const U = FL.util;

  // Esqueletos de dígitos al estilo manuscrito común (y negativo = arriba).
  // [x, y, 'c'] marca una esquina (cambio brusco de dirección).
  const ESQUELETOS = {
    '0': [[[0.52, -1.0], [0.24, -0.9], [0.08, -0.52], [0.16, -0.12], [0.4, 0.0], [0.64, -0.14], [0.73, -0.55], [0.62, -0.9], [0.42, -1.0], [0.33, -0.95]]],
    '1': [[[0.1, -0.7], [0.27, -0.84], [0.42, -1.0, 'c'], [0.41, -0.5], [0.4, 0.0]]],
    '2': [[[0.1, -0.74], [0.26, -0.95], [0.5, -1.0], [0.7, -0.84], [0.66, -0.56], [0.36, -0.26], [0.05, 0.0, 'c'], [0.42, -0.02], [0.82, 0.0]]],
    '3': [[[0.1, -0.86], [0.38, -1.0], [0.64, -0.92], [0.66, -0.72], [0.38, -0.54, 'c'], [0.7, -0.4], [0.74, -0.14], [0.46, 0.0], [0.08, -0.1]]],
    '4': [[[0.55, -1.0], [0.32, -0.66], [0.06, -0.32, 'c'], [0.45, -0.33], [0.86, -0.35]],
          [[0.63, -0.72], [0.61, -0.36], [0.6, 0.0]]],
    '5': [[[0.24, -0.98], [0.21, -0.75], [0.19, -0.54, 'c'], [0.48, -0.64], [0.72, -0.46], [0.72, -0.16], [0.48, 0.0], [0.1, -0.08]],
          [[0.24, -0.99], [0.5, -1.0], [0.78, -1.03]]],
    '6': [[[0.7, -1.0], [0.38, -0.82], [0.15, -0.44], [0.2, -0.08], [0.46, 0.0], [0.7, -0.14], [0.68, -0.42], [0.42, -0.53], [0.16, -0.34]]],
    '7': [[[0.06, -0.97], [0.44, -1.0], [0.82, -1.0, 'c'], [0.56, -0.5], [0.34, 0.0]]],
    '8': [[[0.68, -0.86], [0.44, -1.0], [0.18, -0.86], [0.28, -0.6], [0.62, -0.38], [0.7, -0.1], [0.42, 0.0], [0.14, -0.12], [0.24, -0.4], [0.6, -0.62], [0.7, -0.86], [0.5, -1.0]]],
    '9': [[[0.74, -0.9], [0.5, -1.0], [0.22, -0.88], [0.2, -0.62], [0.46, -0.52], [0.7, -0.64], [0.76, -0.92, 'c'], [0.72, -0.45], [0.62, 0.0]]],
  };

  /** Catmull-Rom uniforme por todos los puntos; `sub` subdivisiones por tramo. */
  function catmullRom(pts, sub) {
    if (pts.length < 2) return pts.map((p) => [p[0], p[1]]);
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    const u = pts[pts.length - 1];
    out.push([u[0], u[1]]);
    return out;
  }

  /** Esqueleto con esquinas → polilínea densa + índices de esquina. */
  function curvaDesdeEsqueleto(cps) {
    const tramos = [];
    let actual = [cps[0]];
    for (let i = 1; i < cps.length; i++) {
      actual.push(cps[i]);
      if (cps[i][2] === 'c' && i < cps.length - 1) { tramos.push(actual); actual = [cps[i]]; }
    }
    tramos.push(actual);
    const pts = [], esquinas = [];
    tramos.forEach((tr, k) => {
      const dens = catmullRom(tr, 24);
      if (k > 0) { esquinas.push(pts.length - 1); dens.shift(); }
      for (const p of dens) pts.push({ x: p[0], y: p[1] });
    });
    return { pts, esquinas };
  }

  /**
   * Asigna tiempos a una polilínea (unidades de altura) siguiendo la ley de
   * potencia 2/3: la mano va rápido en tramos rectos y lenta en curvas cerradas;
   * casi se detiene en las esquinas. Devuelve puntos muestreados a `hz`.
   * op.K: velocidad (alturas/s) a curvatura 1; op.vmax: tope de velocidad.
   */
  function temporizar(pts, esquinas, rng, op) {
    op = op || {};
    const n = pts.length;
    if (n < 2) return pts.map((p) => ({ x: p.x, y: p.y, t: 0 }));
    const s = new Float64Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const L = s[n - 1] || 1e-6;

    // curvatura discreta = ángulo girado / arco
    const k = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
      let da = a2 - a1;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      const ds = (s[i + 1] - s[i - 1]) / 2 || 1e-6;
      k[i] = Math.abs(da) / ds;
    }
    // suavizado de la curvatura en una ventana de ±0.05 alturas
    const ks = new Float64Array(n);
    for (let i = 0, j0 = 0; i < n; i++) {
      while (s[i] - s[j0] > 0.05) j0++;
      let suma = 0, c = 0;
      for (let j = j0; j < n && s[j] - s[i] <= 0.05; j++) { suma += k[j]; c++; }
      ks[i] = suma / c;
    }

    const esqSet = new Set(esquinas);
    const esqS = esquinas.map((i) => s[i]);
    const K = op.K || rng.uniforme(9, 12);
    const vmax = op.vmax || 22;
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let vi = Math.min(vmax, K * Math.pow(ks[i] + 0.7, -1 / 3));
      // arranque y frenado suaves en los extremos del trazo
      let env = (0.15 + 0.85 * U.smoothstep(0, 0.12, s[i])) * (0.25 + 0.75 * U.smoothstep(0, 0.1, L - s[i]));
      for (const se of esqS) env *= 0.12 + 0.88 * U.smoothstep(0, 0.1, Math.abs(s[i] - se));
      v[i] = Math.max(0.25, vi * env);
    }
    const t = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      t[i] = t[i - 1] + ((s[i] - s[i - 1]) / ((v[i] + v[i - 1]) / 2)) * 1000;
      if (esqSet.has(i - 1)) t[i] += rng.uniforme(12, 45); // pausa breve en la esquina
    }
    // muestreo a frecuencia fija (como un digitalizador)
    const dt = 1000 / (op.hz || 120);
    const out = [];
    let j = 0;
    for (let tt = 0; tt < t[n - 1]; tt += dt) {
      while (j < n - 2 && t[j + 1] < tt) j++;
      const f = U.clamp((tt - t[j]) / (t[j + 1] - t[j] || 1), 0, 1);
      out.push({ x: U.lerp(pts[j].x, pts[j + 1].x, f), y: U.lerp(pts[j].y, pts[j + 1].y, f), t: tt });
    }
    out.push({ x: pts[n - 1].x, y: pts[n - 1].y, t: t[n - 1] });
    return out;
  }

  /** Una muestra sintética de un dígito con el "estilo" de la persona ficticia. */
  function generarMuestra(d, rng, estilo) {
    const sx = estilo.ancho * (1 + rng.normal(0, 0.05));
    const sy = 1 + rng.normal(0, 0.045);
    const sh = estilo.inclinacion + rng.normal(0, 0.035);
    const dy = rng.normal(0, 0.03);
    const dx = rng.normal(0, 0.03);
    let jx = 0, jy = 0;
    const trazos = [];
    let tBase = 0;
    for (const cps of ESQUELETOS[d]) {
      // ruido correlacionado entre puntos de control consecutivos
      const mod = cps.map((c) => {
        jx = jx * 0.5 + rng.normal(0, 0.022);
        jy = jy * 0.5 + rng.normal(0, 0.022);
        let x = (c[0] + jx) * sx;
        const y = (c[1] + jy) * sy;
        x -= sh * y; // inclinación hacia la derecha (y<0 es arriba)
        return [x + dx + 0.1, y + dy, c[2]];
      });
      const { pts, esquinas } = curvaDesdeEsqueleto(mod);
      const tm = temporizar(pts, esquinas, rng, { K: estilo.K * (1 + rng.normal(0, 0.08)) });
      const T = tm[tm.length - 1].t || 1;
      const fase = rng.uniforme(0, 6.28);
      const tr = tm.map((p) => {
        const subida = U.smoothstep(0, 35, p.t);
        const bajada = 1 - U.smoothstep(T - 50, T, p.t) * 0.6;
        const pr = U.clamp((0.2 + 0.5 * subida) * bajada + 0.06 * Math.sin(p.t / 90 + fase), 0.02, 1) * estilo.presion;
        return { x: p.x + rng.normal(0, 0.0015), y: p.y + rng.normal(0, 0.0015), t: p.t + tBase, p: pr };
      });
      trazos.push(tr);
      tBase = tr[tr.length - 1].t + rng.uniforme(110, 260); // pausa con el lápiz levantado
    }
    return { tipo: 'pen', trazos };
  }

  /** Perfil completo de demostración (50 muestras), cuantizado como uno real. */
  function generarPerfilDemo(semilla) {
    const rng = U.crearRng(semilla === undefined ? 20261209 : semilla);
    const estilo = {
      ancho: rng.uniforme(0.92, 1.04),
      inclinacion: rng.uniforme(0.07, 0.15),
      K: rng.uniforme(10, 12),
      presion: rng.uniforme(0.85, 1.0),
    };
    const p = FL.Perfil.vacio();
    p.origen = 'demo';
    for (const d of FL.Perfil.DIGITOS) {
      for (let i = 0; i < FL.Perfil.POR_DIGITO; i++) p.muestras[d][i] = generarMuestra(d, rng, estilo);
    }
    // ida y vuelta por el formato compacto: mismas cuantizaciones que una captura real
    return FL.Perfil.deJSON(JSON.parse(JSON.stringify(FL.Perfil.aJSON(p))));
  }

  /**
   * Variante que IMITA una captura con mouse (para evaluar la mitigación):
   * coordenadas cuantizadas a píxel (guía de ~48 px), temblor de baja frecuencia,
   * tiempos lentos y a tirones, sin presión.
   */
  function generarPerfilMouseSimulado(semilla) {
    const base = generarPerfilDemo(semilla);
    const rng = U.crearRng(U.mezclar(semilla || 1, 555));
    const px = 1 / 48;
    for (const d of FL.Perfil.DIGITOS) {
      base.muestras[d] = base.muestras[d].map((m) => {
        let fase = rng.uniforme(0, 100), t = 0;
        const trazos = m.trazos.map((tr) => tr.map((p, i) => {
          const dt = i ? tr[i].t - tr[i - 1].t : 0;
          t += dt * rng.uniforme(2.0, 4.0) + (rng.azar(0.04) ? rng.uniforme(30, 120) : 0);
          fase += 0.15;
          const wx = (U.ruido(fase, 1, 3) - 0.5) * 0.06, wy = (U.ruido(fase, 7, 3) - 0.5) * 0.06;
          return { x: Math.round((p.x + wx) / px) * px, y: Math.round((p.y + wy) / px) * px, t: Math.round(t), p: -1 };
        }));
        return { tipo: 'mouse', trazos };
      });
    }
    return base;
  }

  FL.Demo = { ESQUELETOS, temporizar, generarPerfilDemo, generarPerfilMouseSimulado, catmullRom };
})(typeof window !== 'undefined' ? window : globalThis);
