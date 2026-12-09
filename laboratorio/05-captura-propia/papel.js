/*
 * papel.js — fondo de "esquina de página": papel escaneado (base #f3f0e8 con
 * grano, iluminación irregular, motas de polvo) o papel blanco, y bloques
 * grises tenues que imitan el texto del documento.
 * La esquina representa el ángulo SUPERIOR DERECHO de una hoja A4: el borde
 * derecho del lienzo es el borde de la hoja.
 */
'use strict';
(function (raiz) {
  const FL = raiz.FL;
  const U = FL.util;

  /**
   * o: { tipo: 'escaneado'|'blanco', semilla, texto (bool) }
   * S: píxeles por mm. Wpx/Hpx: tamaño en píxeles de dispositivo.
   */
  function dibujar(ctx, Wpx, Hpx, S, o) {
    const sem = o.semilla | 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (o.tipo === 'blanco') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, Wpx, Hpx);
    } else {
      const img = ctx.createImageData(Wpx, Hpx);
      const d = img.data;
      const base = [243, 240, 232]; // #f3f0e8
      const fq = Math.min(1, 0.9 * S / 6); // grano fino ligado a mm, sin pasar de 1 px
      for (let y = 0; y < Hpx; y++) {
        for (let x = 0; x < Wpx; x++) {
          const k = (y * Wpx + x) * 4;
          const mx = x / S, my = y / S;
          const n1 = U.ruido(mx * 0.35, my * 0.35, sem);        // manchas suaves de iluminación
          const n2 = U.ruido(x * fq, y * fq, sem + 3);          // grano
          const n3 = U.hash2(x, y, sem + 5);                    // ruido de sensor
          const fibra = U.ruido(mx * 6, my * 0.8, sem + 9);     // fibras ligeramente orientadas
          const v = (n1 - 0.5) * 7 + (n2 - 0.5) * 7 + (n3 - 0.5) * 4 + (fibra - 0.5) * 3 - (my / 40) * 2;
          d[k] = base[0] + v;
          d[k + 1] = base[1] + v;
          d[k + 2] = base[2] + v * 1.1;
          d[k + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // motas de polvo del escáner
      const rng = U.crearRng(U.mezclar(sem, 41));
      const motas = Math.round((Wpx * Hpx) / (S * S) / 120);
      for (let i = 0; i < motas; i++) {
        ctx.fillStyle = 'rgba(80,78,72,' + rng.uniforme(0.15, 0.5).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(rng.uniforme(0, Wpx), rng.uniforme(0, Hpx), Math.max(0.5, rng.uniforme(0.03, 0.09) * S), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (o.texto !== false) dibujarTexto(ctx, Wpx, Hpx, S, o);
    ctx.restore();
  }

  /** Bloques grises: final del membrete centrado y párrafos con margen derecho de 25 mm. */
  function dibujarTexto(ctx, Wpx, Hpx, S, o) {
    const rng = U.crearRng(U.mezclar(o.semilla | 0, 17));
    const Wmm = Wpx / S, Hmm = Hpx / S;
    const escaneado = o.tipo !== 'blanco';
    ctx.save();
    ctx.fillStyle = escaneado ? 'rgba(70,70,76,0.30)' : 'rgba(90,90,96,0.26)';
    if (escaneado) ctx.filter = 'blur(' + (0.06 * S).toFixed(2) + 'px)';
    const palabra = (x, y, w, h) => ctx.fillRect(Math.round(x * S), Math.round(y * S), Math.max(1, w * S), Math.max(1, h * S));
    // membrete centrado en la hoja: en la esquina solo se ve su final, a la izquierda
    const finMembrete = Wmm - 64 + rng.uniforme(12, 22);
    for (let x = -10; x < finMembrete;) {
      const w = rng.uniforme(3, 11);
      palabra(x, 10.5, Math.min(w, finMembrete - x), 2.6);
      x += w + 1.6;
    }
    // párrafos
    const margenDer = Wmm - 25;
    let y = 27 + rng.uniforme(0, 3);
    let linea = 0;
    while (y < Hmm + 3) {
      const ultima = linea % 5 === 4; // última línea del párrafo: más corta
      const fin = ultima ? rng.uniforme(-20, margenDer - 8) : margenDer;
      let x = -rng.uniforme(0, 8);
      while (x < fin) {
        const w = rng.uniforme(2, 12);
        palabra(x, y, Math.min(w, fin - x), 2.1 + rng.uniforme(-0.1, 0.25));
        x += w + rng.uniforme(1.2, 1.9);
      }
      y += ultima ? 8 : 5.4;
      linea++;
    }
    ctx.restore();
  }

  FL.Papel = { dibujar };
})(typeof window !== 'undefined' ? window : globalThis);
