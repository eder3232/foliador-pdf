// 02 - Modo de mezcla Multiply + opacidad en pdf-lib y sus forks.
// Para cada libreria genera salida/02_blend_<lib>.pdf (1 pagina A4) con:
//   columna izquierda  = BlendMode.Normal   (con opacidad)
//   columna derecha    = BlendMode.Multiply (con la misma opacidad)
// sobre un fondo con texto negro, una franja amarilla y un gris de "escaneo",
// usando drawText, drawSvgPath, drawImage (PNG RGBA) y drawRectangle.
// Luego VALIDA el PDF: busca /BM /Multiply en los ExtGState y cuenta ExtGStates.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, SALIDA, cargarLib, registrar } from './lib/comun.mjs';
import { segmentosFolio, svgDeSegmento } from './lib/trazo.mjs';

const LIBS = ['pdf-lib', '@cantoo/pdf-lib', '@pdfme/pdf-lib'];
const png = (f) => fs.readFileSync(path.join(BASE, 'assets', f));

for (const nombre of LIBS) {
  const L = await cargarLib(nombre);
  const { PDFDocument, StandardFonts, rgb, BlendMode } = L;
  const doc = await PDFDocument.create();
  const pg = doc.addPage([595.28, 841.89]);
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);

  // --- fondo: "documento" con texto negro, resaltado amarillo y zona gris ---
  pg.drawRectangle({ x: 40, y: 520, width: 515, height: 60, color: rgb(1, 0.95, 0.35) });
  pg.drawRectangle({ x: 40, y: 300, width: 515, height: 90, color: rgb(0.8, 0.8, 0.78) });
  pg.drawRectangle({ x: 40, y: 130, width: 515, height: 110, color: rgb(0.85, 0.92, 1) });
  for (let l = 0; l < 52; l++)
    pg.drawText('Texto original del documento, debe seguir legible bajo el folio. 0123456789 ABCDEFGHIJ abcdefghij xyz', {
      x: 40, y: 790 - l * 14, size: 9.6, font: f, color: rgb(0, 0, 0),
    });
  pg.drawText(`Libreria: ${nombre}   |  izquierda = Normal   derecha = Multiply`, { x: 40, y: 815, size: 11, font: fb, color: rgb(0.7, 0, 0) });

  const azul = rgb(0.1, 0.18, 0.62);
  const marco = await doc.embedPng(png('marco_sello.png'));
  const digs = await Promise.all(['d1_v0', 'd2_v1', 'd3_v2', 'd4_v3'].map((d) => doc.embedPng(png(`digitos/${d}.png`))));

  for (const [col, bm] of [[60, BlendMode.Normal], [320, BlendMode.Multiply]]) {
    const op = 0.85;
    // 1) drawText
    pg.drawText('FOLIO 0123', { x: col, y: 740, size: 30, font: fb, color: azul, opacity: op, blendMode: bm });
    // 2) drawRectangle (tinta plana)
    pg.drawRectangle({ x: col, y: 640, width: 200, height: 40, color: azul, opacity: 0.5, blendMode: bm });
    // 3) drawSvgPath: folio "manuscrito" vectorial, un sub-path por segmento con su opacidad
    for (const s of segmentosFolio('123', 7, { alto: 60, anchoBase: 3 }))
      pg.drawSvgPath(svgDeSegmento(s), { x: col + 10, y: 520, color: azul, opacity: s.op, blendMode: bm });
    // 4) drawImage: sello raster (marco + 4 digitos con textura) sobre texto y zona gris
    const sx = col, sy = 310, esc = 72 / 300; // 300 dpi -> pt
    pg.drawImage(marco, { x: sx, y: sy, width: marco.width * esc * 0.9, height: marco.height * esc * 0.9, opacity: 0.95, blendMode: bm });
    digs.forEach((d, i) =>
      pg.drawImage(d, { x: sx + 8 + i * 13, y: sy + 3, width: d.width * esc, height: d.height * esc, opacity: 0.95, blendMode: bm }));
    // version ampliada x3 del sello para ver la textura
    pg.drawImage(marco, { x: sx, y: 140, width: marco.width * esc * 3, height: marco.height * esc * 3, opacity: 0.95, blendMode: bm });
    digs.forEach((d, i) =>
      pg.drawImage(d, { x: sx + 22 + i * 40, y: 145, width: d.width * esc * 3, height: d.height * esc * 3, opacity: 0.95, blendMode: bm }));
  }

  const bytes = await doc.save({ useObjectStreams: false }); // sin object streams => diccionarios legibles
  const slug = nombre.replace(/[@/]/g, '_').replace(/^_/, '');
  const out = path.join(SALIDA, `02_blend_${slug}.pdf`);
  fs.writeFileSync(out, bytes);

  // --- validacion textual del PDF ---
  const txt = Buffer.from(bytes).toString('latin1');
  const extg = txt.match(/\/Type\s*\/ExtGState[^>]*>>/g) ?? [];
  const mult = extg.filter((d) => /\/BM\s*\/Multiply/.test(d));
  const ejemplo = mult[0]?.replace(/\s+/g, ' ');
  console.log(`${nombre}: ${out}\n  ExtGState: ${extg.length}  con /BM /Multiply: ${mult.length}  ejemplo: ${ejemplo}`);
  registrar(`02_blend_${slug}`, { extgstate: extg.length, multiply: mult.length, ejemplo, bytes: bytes.length });
}
