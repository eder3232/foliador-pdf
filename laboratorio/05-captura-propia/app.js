/*
 * app.js — interfaz del laboratorio 05: captura de la letra propia (Pointer
 * Events), modo guiado para celular, vista de resultados y gestión del perfil.
 *
 * Parámetros de URL (útiles para Chrome headless):
 *   ?demo=1               carga el perfil de demostración EN MEMORIA (no pisa el guardado)
 *   ?demo=mouse           demo "como si se hubiera escrito con mouse" (evalúa la mitigación)
 *   &retemp=0             desactiva el suavizado/re-temporizado de mouse
 *   &vista=captura|resultados|perfil|lupa
 *   &semilla=N            semilla fija para la síntesis
 *   &guiado=1             abre el modo guiado al cargar
 *   &papel=blanco         usa papel blanco en lugar de escaneado
 */
'use strict';
(function () {
  const FL = window.FL, U = FL.util, P = FL.Perfil;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);

  const app = (FL.app = {
    perfil: null,
    esDemo: false,
    lapizVisto: false,
    rechazoPalma: true,
    retemporizarMouse: true,
    semilla: params.has('semilla') ? (+params.get('semilla') >>> 0) : ((Math.random() * 4294967296) >>> 0),
    celdas: {},           // 'd-i' → LienzoCaptura
    seleccion: null,      // folio seleccionado para la lupa
    respaldo: null,       // perfil demo para dígitos sin muestras
  });

  // ===================================================================
  //  Lienzo de captura (una muestra = un dígito escrito una vez)
  // ===================================================================
  class LienzoCaptura {
    constructor(canvas, op) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.op = op || {};
      this.muestra = null;
      this.trazo = null;
      this.pid = null;
      this.t0 = 0;
      this.sesion = null;   // muestra para la que t0 es válido
      this.raf = 0;
      this.alCambiar = null;
      this.alEmpezar = null;
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (e) => this.abajo(e));
      canvas.addEventListener('pointermove', (e) => this.mover(e));
      canvas.addEventListener('pointerup', (e) => this.arriba(e));
      canvas.addEventListener('pointercancel', (e) => this.arriba(e));
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.ajustar();
    }
    /** Geometría de las guías en px CSS: G = altura de guía, yb = línea base. */
    geom() {
      const w = this.c.clientWidth, h = this.c.clientHeight;
      return { w, h, G: h * 0.42, yb: h * 0.75, x0: w * 0.14 };
    }
    ajustar() {
      const dpr = window.devicePixelRatio || 1;
      const w = this.c.clientWidth, h = this.c.clientHeight;
      if (!w || !h) return;
      this.dpr = dpr;
      this.c.width = Math.round(w * dpr);
      this.c.height = Math.round(h * dpr);
      this.dibujar();
    }
    fijar(m) { this.muestra = m; this.sesion = null; this.dibujar(); }
    aNorm(ev) {
      const r = this.c.getBoundingClientRect(), g = this.geom();
      return { x: (ev.clientX - r.left - g.x0) / g.G, y: (ev.clientY - r.top - g.yb) / g.G };
    }
    abajo(e) {
      if (this.pid !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType === 'pen') { app.lapizVisto = true; }
      // rechazo de palma: con lápiz detectado, se ignoran toques del dedo/mano
      if (e.pointerType === 'touch' && app.lapizVisto && app.rechazoPalma) return;
      e.preventDefault();
      try { this.c.setPointerCapture(e.pointerId); } catch (_) { /* nada */ }
      this.pid = e.pointerId;
      if (!this.muestra || !this.muestra.trazos.length) {
        this.muestra = { tipo: e.pointerType || 'mouse', trazos: [] };
        this.t0 = e.timeStamp;
        this.sesion = this.muestra;
      } else if (this.sesion !== this.muestra) {
        // muestra cargada de antes: el nuevo trazo continúa 250 ms después del último
        const ult = this.muestra.trazos[this.muestra.trazos.length - 1];
        this.t0 = e.timeStamp - (ult[ult.length - 1].t + 250);
        this.sesion = this.muestra;
      }
      if (e.pointerType === 'pen') this.muestra.tipo = 'pen';
      this.trazo = [];
      this.muestra.trazos.push(this.trazo);
      this.punto(e);
      if (this.alEmpezar) this.alEmpezar();
      this.dibujar();
    }
    mover(e) {
      if (e.pointerId !== this.pid) return;
      e.preventDefault();
      // eventos "coalesced": todas las muestras del digitalizador entre dos frames
      const lista = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      if (lista.length) for (const ev of lista) this.punto(ev);
      else this.punto(e);
      if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.dibujar(); });
    }
    punto(ev) {
      const q = this.aNorm(ev);
      let t = ev.timeStamp - this.t0;
      const ult = this.trazo[this.trazo.length - 1];
      if (ult) {
        if (t < ult.t) t = ult.t;
        if (Math.abs(ult.x - q.x) < 1e-4 && Math.abs(ult.y - q.y) < 1e-4) return;
      }
      this.trazo.push({ x: q.x, y: q.y, t, p: ev.pointerType === 'pen' ? ev.pressure : -1 });
    }
    arriba(e) {
      if (e.pointerId !== this.pid) return;
      this.pid = null;
      if (this.trazo && !this.trazo.length) this.muestra.trazos.pop();
      this.trazo = null;
      this.dibujar();
      if (this.alCambiar) this.alCambiar(this.muestra);
    }
    deshacer() {
      if (!this.muestra) return;
      this.muestra.trazos.pop();
      if (!this.muestra.trazos.length) this.muestra = null;
      this.dibujar();
      if (this.alCambiar) this.alCambiar(this.muestra);
    }
    borrar() {
      this.muestra = null;
      this.dibujar();
      if (this.alCambiar) this.alCambiar(null);
    }
    dibujar() {
      const ctx = this.ctx, g = this.geom(), dpr = this.dpr || 1;
      if (!g.w) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, this.c.width, this.c.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // guías: superior (punteada) y línea base (continua)
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#c3cee6';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(4, g.yb - g.G + 0.5); ctx.lineTo(g.w - 4, g.yb - g.G + 0.5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#7f95bf';
      ctx.beginPath(); ctx.moveTo(4, g.yb + 0.5); ctx.lineTo(g.w - 4, g.yb + 0.5); ctx.stroke();
      if (this.op.etiqueta) {
        ctx.fillStyle = '#b5bccb';
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillText(this.op.etiqueta, 5, 12);
      }
      if (!this.muestra || !this.muestra.trazos.length) return;
      if (this.pid !== null) { this.trazosSimples(); return; } // mientras escribe: rápido
      try {
        let m = this.muestra;
        if (m.tipo === 'mouse' && app.retemporizarMouse) m = FL.Sintesis.retemporizar(m, U.crearRng(5));
        FL.Boligrafo.dibujarMuestra(ctx, m, {
          // vista previa con proporciones reales de un folio de `alturaPreviaMM` mm
          pxPorMM: (g.G * dpr) / (this.op.alturaPreviaMM || 5), ox: g.x0 * dpr, oy: g.yb * dpr,
          alturaMM: this.op.alturaPreviaMM || 5, anchoMM: 0.45, presionMediana: app.presionMediana || 0.5,
        });
      } catch (err) {
        console.error(err);
        this.trazosSimples();
      }
    }
    trazosSimples() {
      const ctx = this.ctx, g = this.geom(), dpr = this.dpr || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = 'rgba(30,45,140,0.85)';
      ctx.lineWidth = Math.max(1.5, g.G * 0.05);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const tr of this.muestra.trazos) {
        ctx.beginPath();
        tr.forEach((p, i) => {
          const x = g.x0 + p.x * g.G, y = g.yb + p.y * g.G;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        if (tr.length === 1) ctx.lineTo(g.x0 + tr[0].x * g.G + 0.1, g.yb + tr[0].y * g.G);
        ctx.stroke();
      }
    }
  }

  // ===================================================================
  //  Perfil: carga, guardado y estado
  // ===================================================================
  function guardarPerfil() {
    if (app.esDemo && app.perfil.origen === 'demo' && params.has('demo')) {
      $('#guardado').textContent = 'demo en memoria (no se guarda)';
      return;
    }
    const ok = P.guardar(app.perfil);
    $('#guardado').textContent = ok ? 'guardado en este navegador ' + new Date().toLocaleTimeString() : 'no se pudo guardar (localStorage bloqueado)';
  }

  function actualizarEstado() {
    const est = P.estadisticas(app.perfil);
    app.presionMediana = est.presionMediana;
    $('#progreso').textContent = est.llenas + ' / ' + est.total + ' muestras' + (app.perfil.origen === 'demo' ? ' (demostración)' : '');
    const nombres = { pen: 'lápiz', touch: 'dedo', mouse: 'mouse' };
    const partes = Object.keys(est.tipos).filter((k) => est.tipos[k]).map((k) => nombres[k] + ': ' + est.tipos[k]);
    $('#dispositivo').textContent = partes.length ? 'dispositivo — ' + partes.join(', ') : 'dispositivo — aún nada';
    $('#aviso-mouse').hidden = !(est.tipos.mouse > 0 && est.tipos.mouse >= est.llenas / 2);
    for (const d of P.DIGITOS) for (let i = 0; i < P.POR_DIGITO; i++) {
      const cel = app.celdas[d + '-' + i];
      if (cel) cel.c.parentElement.classList.toggle('llena', !!app.perfil.muestras[d][i]);
    }
    actualizarResumenPerfil();
  }

  function fijarPerfil(perfil, esDemo) {
    app.perfil = perfil;
    app.esDemo = !!esDemo;
    for (const d of P.DIGITOS) for (let i = 0; i < P.POR_DIGITO; i++) {
      const cel = app.celdas[d + '-' + i];
      if (cel) cel.fijar(perfil.muestras[d][i]);
    }
    actualizarEstado();
  }

  // ===================================================================
  //  Rejilla de captura
  // ===================================================================
  function construirCaptura() {
    const cont = $('#rejilla-captura');
    cont.innerHTML = '';
    for (const d of P.DIGITOS) {
      const fila = document.createElement('div');
      fila.className = 'fila-digito';
      const et = document.createElement('div');
      et.className = 'etiqueta';
      et.textContent = d;
      fila.appendChild(et);
      for (let i = 0; i < P.POR_DIGITO; i++) {
        const celda = document.createElement('div');
        celda.className = 'celda';
        const cv = document.createElement('canvas');
        cv.className = 'lienzo-celda';
        cv.setAttribute('aria-label', 'Escribe el ' + d + ', muestra ' + (i + 1));
        celda.appendChild(cv);
        const mini = document.createElement('div');
        mini.className = 'mini';
        const bDes = document.createElement('button');
        bDes.textContent = 'deshacer';
        bDes.title = 'Quitar el último trazo';
        const bBor = document.createElement('button');
        bBor.textContent = 'borrar';
        bBor.title = 'Borrar la muestra para rehacerla';
        mini.append(bDes, bBor);
        celda.appendChild(mini);
        fila.appendChild(celda);
        // el lienzo se crea cuando ya está en el DOM (para conocer su tamaño)
        app.celdas[d + '-' + i] = { pendiente: { cv, d, i, bDes, bBor } };
      }
      cont.appendChild(fila);
    }
    for (const key in app.celdas) {
      const { cv, d, i, bDes, bBor } = app.celdas[key].pendiente;
      const lz = new LienzoCaptura(cv, { etiqueta: d + ' · ' + (i + 1) });
      lz.alCambiar = (m) => { app.perfil.muestras[d][i] = m; if (app.perfil.origen === 'demo') app.perfil.origen = 'usuario'; guardarPerfil(); actualizarEstado(); };
      bDes.onclick = () => lz.deshacer();
      bBor.onclick = () => lz.borrar();
      app.celdas[key] = lz;
    }
  }

  // ===================================================================
  //  Modo guiado (pantalla grande, ideal en celular)
  // ===================================================================
  const guiado = { lz: null, idx: 0, timer: 0 };
  const ranuras = [];
  for (const d of P.DIGITOS) for (let i = 0; i < P.POR_DIGITO; i++) ranuras.push({ d, i });

  function abrirGuiado() {
    $('#guiado').hidden = false;
    if (!guiado.lz) {
      guiado.lz = new LienzoCaptura($('#guiado-lienzo'), { alturaPreviaMM: 8 });
      guiado.lz.alEmpezar = () => clearTimeout(guiado.timer);
      guiado.lz.alCambiar = (m) => {
        const { d, i } = ranuras[guiado.idx];
        app.perfil.muestras[d][i] = m;
        if (app.perfil.origen === 'demo') app.perfil.origen = 'usuario';
        app.celdas[d + '-' + i].fijar(m);
        guardarPerfil();
        actualizarEstado();
        tituloGuiado();
        clearTimeout(guiado.timer);
        if (m && $('#guiado-auto').checked) guiado.timer = setTimeout(() => irGuiado(+1), 1200);
      };
    } else {
      guiado.lz.ajustar();
    }
    const vacia = ranuras.findIndex(({ d, i }) => !app.perfil.muestras[d][i]);
    irGuiado(0, vacia >= 0 ? vacia : 0);
  }
  function tituloGuiado() {
    const { d, i } = ranuras[guiado.idx];
    const est = P.estadisticas(app.perfil);
    $('#guiado-titulo').innerHTML = 'Escribe el <strong>' + d + '</strong> · muestra ' + (i + 1) + ' de 5 <small>(' + est.llenas + '/50)</small>';
  }
  function irGuiado(delta, absoluto) {
    clearTimeout(guiado.timer);
    guiado.idx = absoluto !== undefined ? absoluto : (guiado.idx + delta + ranuras.length) % ranuras.length;
    const { d, i } = ranuras[guiado.idx];
    guiado.lz.ajustar();
    guiado.lz.fijar(app.perfil.muestras[d][i]);
    tituloGuiado();
  }

  // ===================================================================
  //  Resultados: rejilla de 24 esquinas de página + lupas
  // ===================================================================
  const TILE = { wMM: 64, hMM: 38, pxPorMMcss: 5 };
  const LUPA = { xMM: 64 - 36, yMM: 0, wMM: 36, hMM: 21, pxPorMMcss: 17.5 };

  function leerControles() {
    const v = (id) => parseFloat($(id).value);
    let desde = Math.max(1, Math.round(v('#c-desde')) || 1);
    let hasta = Math.max(desde, Math.round(v('#c-hasta')) || desde);
    const out = {
      desde, hasta,
      alturaMM: v('#c-altura'), anchoMM: v('#c-ancho'), espaciado: v('#c-esp'),
      variacion: v('#c-var'), saltos: v('#c-saltos'), papel: $('#c-papel').value,
    };
    $('#o-altura').textContent = out.alturaMM.toFixed(1) + ' mm';
    $('#o-ancho').textContent = out.anchoMM.toFixed(2) + ' mm';
    $('#o-esp').textContent = out.espaciado.toFixed(2) + ' alt.';
    $('#o-var').textContent = '×' + out.variacion.toFixed(2);
    $('#o-saltos').textContent = '×' + out.saltos.toFixed(1);
    return out;
  }

  function crearGenerador(c) {
    if (!app.respaldo) app.respaldo = FL.Demo.generarPerfilDemo(777);
    return FL.Sintesis.crearGenerador(app.perfil, {
      desde: c.desde, hasta: c.hasta, semilla: app.semilla,
      alturaMM: c.alturaMM, anchoMM: c.anchoMM, espaciado: c.espaciado, variacion: c.variacion,
      rotacionBase: -1.0, margenDerMM: 12, margenSupMM: 7, anchoTileMM: TILE.wMM,
      respaldo: app.respaldo, retemporizarMouse: app.retemporizarMouse,
    });
  }

  /** Dibuja una región de la esquina de página (papel + folio) en un canvas. */
  function pintarRegion(cv, folio, c, region, pxPorMMcss, semillaPapel) {
    const dpr = window.devicePixelRatio || 1;
    const S = pxPorMMcss * dpr;
    cv.style.width = Math.round(region.wMM * pxPorMMcss) + 'px';
    cv.style.height = Math.round(region.hMM * pxPorMMcss) + 'px';
    cv.width = Math.round(region.wMM * S);
    cv.height = Math.round(region.hMM * S);
    const ctx = cv.getContext('2d');
    // el papel se dibuja como esquina completa y se recorta a la región
    const ox = -region.xMM * S, oy = -region.yMM * S;
    const papel = document.createElement('canvas');
    papel.width = Math.round(TILE.wMM * S);
    papel.height = Math.round(TILE.hMM * S);
    FL.Papel.dibujar(papel.getContext('2d'), papel.width, papel.height, S, { tipo: c.papel, semilla: semillaPapel });
    ctx.drawImage(papel, ox, oy);
    if (folio) FL.Boligrafo.dibujarFolio(ctx, folio, { pxPorMM: S, ox, oy, modo: 'multiply', saltos: c.saltos, semillaPapel, desenfoque: c.papel === 'escaneado' ? 0.035 * S : 0 });
  }

  let gen = null, ctrl = null;
  function renderResultados() {
    ctrl = leerControles();
    const est = P.estadisticas(app.perfil);
    const aviso = $('#aviso-resultados');
    const grid = $('#rejilla-folios');
    grid.innerHTML = '';
    $('#lupas').innerHTML = '';
    if (!est.llenas) {
      aviso.hidden = false;
      aviso.textContent = 'Aún no hay muestras. Escribe en la pestaña «Captura» o pulsa «Cargar muestras de demostración».';
      return;
    }
    const t0 = performance.now();
    gen = crearGenerador(ctrl);
    const msgs = [];
    if (gen.faltantes.length) msgs.push('Faltan muestras de: ' + gen.faltantes.join(', ') + ' — para esos dígitos se usan muestras de demostración.');
    const N = ctrl.hasta - ctrl.desde + 1;
    if (N > 24) msgs.push('Se muestran las primeras 24 de ' + N + ' esquinas.');
    if (app.perfil.origen === 'demo') msgs.push('Perfil de DEMOSTRACIÓN (letra sintética). Con tu letra real el resultado es más creíble.');
    aviso.hidden = !msgs.length;
    aviso.textContent = msgs.join(' ');
    if (app.seleccion === null || app.seleccion < ctrl.desde || app.seleccion > ctrl.hasta) app.seleccion = ctrl.desde;
    const cuantos = Math.min(24, N);
    for (let k = 0; k < cuantos; k++) {
      const numero = ctrl.desde + k;
      const folio = gen.folio(numero);
      const fig = document.createElement('figure');
      fig.className = 'tile' + (numero === app.seleccion ? ' sel' : '');
      const cv = document.createElement('canvas');
      fig.appendChild(cv);
      const cap = document.createElement('figcaption');
      cap.textContent = 'Folio ' + numero + ' · muestras ' + folio.muestras.map((u) => u.d + '#' + u.n).join(' ');
      fig.appendChild(cap);
      fig.onclick = () => { app.seleccion = numero; document.querySelectorAll('.tile.sel').forEach((t) => t.classList.remove('sel')); fig.classList.add('sel'); renderLupas(); };
      grid.appendChild(fig);
      pintarRegion(cv, folio, ctrl, { xMM: 0, yMM: 0, wMM: TILE.wMM, hMM: TILE.hMM }, TILE.pxPorMMcss, U.mezclar(app.semilla, numero, 3));
    }
    const t1 = performance.now();
    renderLupas();
    $('#tiempos').textContent = cuantos + ' esquinas en ' + Math.round(t1 - t0) + ' ms · 4 lupas en ' + Math.round(performance.now() - t1) + ' ms';
  }

  function renderLupas() {
    if (!gen) return;
    const cont = $('#lupas');
    cont.innerHTML = '';
    for (let k = 0; k < 4; k++) {
      const numero = app.seleccion + k;
      if (numero > ctrl.hasta) break;
      const folio = gen.folio(numero);
      const fig = document.createElement('figure');
      const cv = document.createElement('canvas');
      fig.appendChild(cv);
      const cap = document.createElement('figcaption');
      cap.textContent = 'Folio ' + numero + ' — altura ' + folio.alturaMM.toFixed(2) + ' mm, grosor ' + folio.tinta.anchoMM.toFixed(2) + ' mm';
      fig.appendChild(cap);
      cont.appendChild(fig);
      pintarRegion(cv, folio, ctrl, LUPA, LUPA.pxPorMMcss, U.mezclar(app.semilla, numero, 3));
    }
  }

  /** PNG con fondo transparente a 600 ppp del folio seleccionado (lo que se estamparía en el PDF). */
  function descargarPNG() {
    if (!gen) return;
    const folio = gen.folio(app.seleccion);
    if (!folio) return;
    const S = 600 / 25.4;
    const b = U.caja(folio.trazos.map((t) => t.pts));
    const m = 1.5;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((b.w + 2 * m) * S);
    cv.height = Math.ceil((b.h + 2 * m) * S);
    FL.Boligrafo.dibujarFolio(cv.getContext('2d'), folio, {
      pxPorMM: S, ox: -(b.minX - m) * S, oy: -(b.minY - m) * S, modo: 'source-over', saltos: ctrl.saltos, semillaPapel: 1,
    });
    cv.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'folio-' + folio.numero + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, 'image/png');
  }

  // ===================================================================
  //  Perfil: exportar / importar
  // ===================================================================
  function textoPerfil() { return JSON.stringify(P.aJSON(app.perfil)); }
  function actualizarResumenPerfil() {
    const el = $('#perfil-resumen');
    if (!el || !app.perfil) return;
    const est = P.estadisticas(app.perfil);
    const txt = textoPerfil();
    let puntos = 0, trazos = 0;
    for (const d of P.DIGITOS) for (const m of app.perfil.muestras[d]) if (m) { trazos += m.trazos.length; for (const t of m.trazos) puntos += t.length; }
    el.textContent =
      'Origen: ' + app.perfil.origen + '\n' +
      'Muestras: ' + est.llenas + ' / ' + est.total + (est.digitosVacios.length ? '  (sin muestras: ' + est.digitosVacios.join(', ') + ')' : '') + '\n' +
      'Dispositivos: lápiz ' + est.tipos.pen + ', dedo ' + est.tipos.touch + ', mouse ' + est.tipos.mouse + '\n' +
      'Trazos: ' + trazos + ' · puntos: ' + puntos + '\n' +
      'Altura mediana del dígito: ' + est.alturaMediana.toFixed(3) + ' unidades de guía · presión mediana: ' + est.presionMediana.toFixed(2) + '\n' +
      'Tamaño del JSON: ' + (txt.length / 1024).toFixed(1) + ' KB (' + txt.length + ' bytes)';
  }
  function importarTexto(txt) {
    try {
      const p = P.deJSON(JSON.parse(txt));
      fijarPerfil(p, false);
      P.guardar(p);
      $('#guardado').textContent = 'perfil importado y guardado';
      alert('Perfil importado: ' + P.estadisticas(p).llenas + ' muestras.');
    } catch (e) {
      alert('No se pudo importar: ' + e.message);
    }
  }

  // ===================================================================
  //  Navegación y arranque
  // ===================================================================
  function mostrarVista(v) {
    const real = v === 'lupa' ? 'resultados' : v;
    document.querySelectorAll('.vista').forEach((s) => (s.hidden = s.id !== 'vista-' + real));
    document.querySelectorAll('.pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === real));
    if (real === 'captura') for (const k in app.celdas) app.celdas[k].ajustar();
    if (real === 'resultados') renderResultados();
    if (v === 'lupa') $('#rejilla-folios').style.display = 'none';
  }

  function init() {
    construirCaptura();
    const guardado = P.cargar();
    if (params.get('retemp') === '0') { app.retemporizarMouse = false; $('#chk-retemp').checked = false; }
    if (params.get('demo') === '1') fijarPerfil(FL.Demo.generarPerfilDemo(), true);
    else if (params.get('demo') === 'mouse') fijarPerfil(FL.Demo.generarPerfilMouseSimulado(), true);
    else fijarPerfil(guardado || P.vacio(), false);

    document.querySelectorAll('.pestanas button').forEach((b) => (b.onclick = () => mostrarVista(b.dataset.vista)));
    $('#btn-demo').onclick = () => {
      const est = P.estadisticas(app.perfil);
      if (est.llenas && app.perfil.origen !== 'demo' && !confirm('Esto reemplaza tus ' + est.llenas + ' muestras por las de demostración. ¿Continuar? (Exporta antes si quieres conservarlas)')) return;
      fijarPerfil(FL.Demo.generarPerfilDemo(((Math.random() * 1e9) | 0) >>> 0), true);
      P.guardar(app.perfil);
      $('#guardado').textContent = 'demo cargada y guardada';
    };
    $('#btn-borrar-todo').onclick = () => {
      if (!confirm('¿Borrar las 50 muestras? (no se puede deshacer)')) return;
      fijarPerfil(P.vacio(), false);
      P.guardar(app.perfil);
    };
    $('#chk-palma').onchange = (e) => (app.rechazoPalma = e.target.checked);
    $('#chk-retemp').onchange = (e) => { app.retemporizarMouse = e.target.checked; for (const k in app.celdas) app.celdas[k].dibujar(); };
    $('#btn-guiado').onclick = abrirGuiado;
    $('#guiado-cerrar').onclick = () => { clearTimeout(guiado.timer); $('#guiado').hidden = true; };
    $('#guiado-ant').onclick = () => irGuiado(-1);
    $('#guiado-sig').onclick = () => irGuiado(+1);
    $('#guiado-deshacer').onclick = () => guiado.lz && guiado.lz.deshacer();
    $('#guiado-borrar').onclick = () => guiado.lz && guiado.lz.borrar();

    let deb = 0;
    $('#controles').addEventListener('input', () => { leerControles(); clearTimeout(deb); deb = setTimeout(renderResultados, 180); });
    $('#btn-regenerar').onclick = () => { app.semilla = (Math.random() * 4294967296) >>> 0; renderResultados(); };
    $('#btn-png').onclick = descargarPNG;

    $('#btn-exportar').onclick = () => {
      const blob = new Blob([JSON.stringify(P.aJSON(app.perfil), null, 0)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'perfil-letra-foliador.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#in-importar').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      f.text().then(importarTexto);
      e.target.value = '';
    };
    $('#btn-copiar').onclick = () => {
      const txt = textoPerfil();
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
        .then(() => alert('JSON copiado (' + (txt.length / 1024).toFixed(1) + ' KB).'))
        .catch(() => { $('#perfil-texto').value = txt; $('#perfil-texto').select(); alert('Cópialo manualmente desde el cuadro de texto.'); });
    };
    $('#btn-importar-texto').onclick = () => importarTexto($('#perfil-texto').value);

    let rz = 0;
    window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { for (const k in app.celdas) app.celdas[k].ajustar(); if (guiado.lz && !$('#guiado').hidden) guiado.lz.ajustar(); }, 150); });

    if (params.get('papel') === 'blanco') $('#c-papel').value = 'blanco';
    leerControles();
    const vista = params.get('vista') || (params.has('demo') ? 'resultados' : 'captura');
    mostrarVista(vista);
    if (params.get('guiado') === '1') abrirGuiado();
  }

  init();
})();
