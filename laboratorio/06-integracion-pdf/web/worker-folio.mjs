// Module Worker: TODO el pipeline de foliado sin DOM.
//  - texturas/digitos generados con OffscreenCanvas (convertToBlob -> PNG)
//  - pdf-lib (bundle ESM de node_modules) carga, estampa vector + raster y guarda
// Recibe {lib, pdf, n}; responde {ok, tiempos, bytes(ArrayBuffer transferido)}.
import { segmentosFolio, opsDeSegmento, anchoFolio } from '../lib/trazo.mjs'; // modulo puro (sin node:*)

const LIBS = {
  'pdf-lib': '/node_modules/pdf-lib/dist/pdf-lib.esm.min.js',
  '@cantoo/pdf-lib': '/node_modules/@cantoo/pdf-lib/dist/pdf-lib.esm.min.js',
};

// --- textura de tinta con OffscreenCanvas: dibuja forma en alfa y la "ensucia" con ruido ---
async function pngTexturizado(w, h, dibujar, semilla) {
  const cv = new OffscreenCanvas(w, h);
  const cx = cv.getContext('2d');
  cx.fillStyle = '#000';
  cx.strokeStyle = '#000';
  dibujar(cx);
  const im = cx.getImageData(0, 0, w, h);
  let s = semilla;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < im.data.length; i += 4) {
    const a = im.data[i + 3] / 255;
    const dens = Math.min(1, Math.max(0, 0.6 + (rnd() - 0.5) * 0.9)) * (rnd() < 0.04 ? 0.2 : 1);
    im.data[i] = 52; im.data[i + 1] = 48; im.data[i + 2] = 140; // tinta de tampon
    im.data[i + 3] = Math.round(255 * a * dens);
  }
  cx.putImageData(im, 0, 0);
  const blob = await cv.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

self.onmessage = async ({ data }) => {
  const t = {};
  let t0 = performance.now();
  const lap = (k) => { const a = performance.now(); t[k] = Math.round(a - t0); t0 = a; };
  try {
    const entorno = {
      document: typeof document, window: typeof window, OffscreenCanvas: typeof OffscreenCanvas,
      CompressionStream: typeof CompressionStream, userAgent: navigator.userAgent,
    };
    const L = await import(LIBS[data.lib]);
    lap('importarLib');
    const { PDFDocument, PDFName, BlendMode } = L;

    // 1) texturas: marco + 10 digitos x 2 variantes
    const marco = await pngTexturizado(260, 110, (c) => {
      c.lineWidth = 5; c.beginPath(); c.roundRect(4, 4, 252, 102, 10); c.stroke();
      c.font = 'bold 26px monospace'; c.fillText('FOLIO', 14, 32);
    }, 7);
    const digs = [];
    for (let d = 0; d < 10; d++)
      for (let v = 0; v < 2; v++)
        digs.push(await pngTexturizado(50, 70, (c) => { c.font = 'bold 64px monospace'; c.textBaseline = 'middle'; c.fillText(String(d), 7 + v, 38); }, d * 31 + v));
    lap('texturasOffscreenCanvas');

    // 2) cargar PDF
    const bytesIn = new Uint8Array(await (await fetch('/' + data.pdf)).arrayBuffer());
    const doc = await PDFDocument.load(bytesIn);
    while (doc.getPageCount() > data.n) doc.removePage(doc.getPageCount() - 1);
    lap('cargarPdf');

    // 3) estampar: sello raster reutilizado (izq) + folio manuscrito vectorial optimizado (der)
    const imMarco = await doc.embedPng(marco);
    const imDigs = await Promise.all(digs.map((b) => doc.embedPng(b)));
    const gs = Array.from({ length: 16 }, (_, i) => doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: +(0.3 + (0.7 * i) / 15).toFixed(3), BM: 'Multiply' })));
    const esc = 72 / 300;
    doc.getPages().forEach((pg, i) => {
      const { x: cx0, y: cy0, width, height } = pg.getCropBox();
      // raster
      const sx = cx0 + width - 28 - 62 - 120, sy = cy0 + height - 28 - 26;
      pg.drawImage(imMarco, { x: sx, y: sy, width: 260 * esc, height: 110 * esc, opacity: 0.95, blendMode: BlendMode.Multiply });
      [...String(i + 1).padStart(4, '0')].forEach((ch, k) => {
        pg.drawImage(imDigs[Number(ch) * 2 + (i + k) % 2], { x: sx + 6 + k * 14.5, y: sy + 2, width: 50 * esc, height: 70 * esc, opacity: 0.95, blendMode: BlendMode.Multiply });
      });
      // vector
      const txt = String(i + 1).padStart(3, '0');
      const x = cx0 + width - 28 - anchoFolio(txt), y = cy0 + height - 28 - 22;
      let s = 'q 0.1 0.18 0.62 rg\n', cur = -1;
      const usados = new Set();
      for (const seg of segmentosFolio(txt, i + 1)) {
        const n = Math.max(0, Math.min(15, Math.round(((seg.op - 0.3) / 0.7) * 15)));
        if (n !== cur) { s += `/FoA${n} gs\n`; cur = n; usados.add(n); }
        s += opsDeSegmento(seg, x, y, 1) + '\n';
      }
      for (const n of usados) pg.node.setExtGState(PDFName.of(`FoA${n}`), gs[n]);
      pg.node.addContentStream(doc.context.register(doc.context.flateStream(s + 'Q\n')));
    });
    lap('estampar');
    const out = await doc.save();
    lap('guardar');
    self.postMessage({ ok: true, lib: data.lib, entorno, tiempos: t, paginas: doc.getPageCount(), bytesEntrada: bytesIn.length, bytesSalida: out.length, pdf: out.buffer }, [out.buffer]);
  } catch (e) {
    self.postMessage({ ok: false, lib: data.lib, error: String(e.stack ?? e) });
  }
};
