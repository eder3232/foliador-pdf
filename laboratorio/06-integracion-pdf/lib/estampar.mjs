// Variantes de estampado de folio sobre un PDF ya cargado (pdf-lib o forks).
// Cada variante recibe (L = modulo de la libreria, doc, opciones) y estampa TODAS las paginas
// "arriba a la derecha", con Multiply. Devuelve metricas propias de la variante.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, folioTexto } from './comun.mjs';
import { segmentosFolio, svgDeSegmento, opsDeSegmento, anchoFolio, prng } from './trazo.mjs';

const AZUL = [0.1, 0.18, 0.62];
const MARGEN = 28; // pt (~1 cm)
const ALTO = 22; // alto del folio manuscrito, pt
const NIVELES = 16; // niveles de opacidad cuantizada en las variantes optimizadas
const DEC = Number(process.env.DEC ?? 1); // decimales de coordenadas (0.1 pt = 0.035 mm)

// Rectangulo visible: CropBox (por defecto = MediaBox). En este benchmark las paginas
// no tienen /Rotate; el manejo de rotacion esta en 06-rotacion-cropbox.mjs.
function esquinaSupDer(page, ancho, alto) {
  const { x, y, width, height } = page.getCropBox();
  return { x: x + width - MARGEN - ancho, y: y + height - MARGEN - alto };
}

/** Crea (una vez por documento) los ExtGState compartidos: NIVELES opacidades x Multiply. */
function extGStatesCompartidos(L, doc) {
  return Array.from({ length: NIVELES }, (_, i) =>
    doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: +(0.3 + (0.7 * i) / (NIVELES - 1)).toFixed(3), BM: 'Multiply' })));
}
const nivel = (op) => Math.max(0, Math.min(NIVELES - 1, Math.round(((op - 0.3) / 0.7) * (NIVELES - 1))));

export const VARIANTES = {
  // ---------------- VECTOR (manuscrito) ----------------

  /** V-A: API publica drawSvgPath, un sub-path por segmento con su opacidad exacta.
   *  pdf-lib crea un ExtGState NUEVO por cada llamada (no deduplica). */
  async 'vector-ingenuo'(L, doc) {
    const { rgb, BlendMode } = L;
    let segs = 0;
    doc.getPages().forEach((pg, i) => {
      const t = folioTexto(i + 1);
      const { x, y } = esquinaSupDer(pg, anchoFolio(t, ALTO), ALTO);
      for (const s of segmentosFolio(t, i + 1, { alto: ALTO })) {
        pg.drawSvgPath(svgDeSegmento(s), { x, y, color: rgb(...AZUL), opacity: s.op, blendMode: BlendMode.Multiply });
        segs++;
      }
    });
    return { segmentos: segs };
  },

  /** V-B: un content stream crudo por pagina, opacidad cuantizada a 16 niveles con
   *  ExtGState COMPARTIDOS por todo el documento. */
  async 'vector-optimizado'(L, doc) {
    const { PDFName } = L;
    const gs = extGStatesCompartidos(L, doc);
    let segs = 0;
    doc.getPages().forEach((pg, i) => {
      const t = folioTexto(i + 1);
      const { x, y } = esquinaSupDer(pg, anchoFolio(t, ALTO), ALTO);
      let s = `q ${AZUL.join(' ')} rg\n`;
      let cur = -1;
      const usados = new Set();
      for (const seg of segmentosFolio(t, i + 1, { alto: ALTO })) {
        const n = nivel(seg.op);
        if (n !== cur) { s += `/FoA${n} gs\n`; cur = n; usados.add(n); }
        s += opsDeSegmento(seg, x, y, DEC) + "\n";
        segs++;
      }
      s += 'Q\n';
      for (const n of usados) pg.node.setExtGState(PDFName.of(`FoA${n}`), gs[n]);
      pg.node.addContentStream(doc.context.register(doc.context.flateStream(s)));
    });
    return { segmentos: segs };
  },

  /** V-C: cada digito (10 x 4 variantes de trazo) es un Form XObject creado UNA vez;
   *  cada pagina solo hace 3 "Do". Repite formas entre paginas (menos "unico"). */
  async 'vector-xobject'(L, doc) {
    const { PDFName } = L;
    const gs = extGStatesCompartidos(L, doc);
    const formas = new Map();
    const forma = (d, v) => {
      const k = `${d}${v}`;
      if (formas.has(k)) return formas.get(k);
      let s = `${AZUL.join(' ')} rg\n`, cur = -1;
      const usados = {};
      for (const seg of segmentosFolio(String(d), 1000 + d * 10 + v, { alto: ALTO })) {
        const n = nivel(seg.op);
        if (n !== cur) { s += `/FoA${n} gs\n`; cur = n; usados[`FoA${n}`] = gs[n]; }
        s += opsDeSegmento(seg, 0, 0, DEC) + "\n";
      }
      const ref = doc.context.register(doc.context.flateStream(s, {
        Type: 'XObject', Subtype: 'Form', BBox: [-5, -5, ALTO + 10, ALTO + 5],
        Resources: { ExtGState: usados },
      }));
      formas.set(k, ref);
      return ref;
    };
    doc.getPages().forEach((pg, i) => {
      const t = folioTexto(i + 1);
      const { x, y } = esquinaSupDer(pg, anchoFolio(t, ALTO), ALTO);
      const r = prng(i + 1);
      let s = 'q\n';
      [...t].forEach((ch, k) => {
        const v = Math.floor(r() * 4);
        const nombre = `FoD${ch}${v}`;
        pg.node.setXObject(PDFName.of(nombre), forma(ch, v));
        s += `q 1 0 0 1 ${(x + k * ALTO * 0.74 + (r() - 0.5)).toFixed(2)} ${(y + (r() - 0.5) * 1.5).toFixed(2)} cm /${nombre} Do Q\n`;
      });
      s += 'Q\n';
      pg.node.addContentStream(doc.context.register(doc.context.flateStream(s)));
    });
    return { formas: formas.size };
  },

  // ---------------- RASTER (sello numerador) ----------------

  /** R-1: 40 PNG de digitos + marco incrustados UNA vez; cada pagina reutiliza los XObject. */
  async 'raster-reutilizado'(L, doc) {
    const { BlendMode } = L;
    const dir = path.join(BASE, 'assets');
    const cache = new Map();
    const img = async (f) => {
      if (!cache.has(f)) cache.set(f, await doc.embedPng(fs.readFileSync(path.join(dir, f))));
      return cache.get(f);
    };
    const esc = 72 / 300; // PNG a 300 dpi
    const pags = doc.getPages();
    for (let i = 0; i < pags.length; i++) {
      const pg = pags[i];
      const r = prng(i + 1);
      const marco = await img('marco_sello.png');
      const w = marco.width * esc, h = marco.height * esc;
      const { x, y } = esquinaSupDer(pg, w, h);
      pg.drawImage(marco, { x, y, width: w, height: h, opacity: 0.95, blendMode: BlendMode.Multiply });
      const t = folioTexto(i + 1, 4);
      for (let k = 0; k < 4; k++) {
        const d = await img(`digitos/d${t[k]}_v${Math.floor(r() * 4)}.png`);
        pg.drawImage(d, { x: x + 6 + k * 14.5 + (r() - 0.5), y: y + 2 + (r() - 0.5), width: d.width * esc, height: d.height * esc, opacity: 0.95, blendMode: BlendMode.Multiply });
      }
    }
    return { imagenesIncrustadas: cache.size };
  },

  /** R-2: un PNG RGBA UNICO 600x250 por pagina (pdf-lib lo re-codifica: RGB Flate + SMask). */
  async 'raster-unico-png'(L, doc) {
    const { BlendMode } = L;
    const dir = path.join(BASE, 'assets', 'por_pagina');
    const pags = doc.getPages();
    let bytesPng = 0;
    for (let i = 0; i < pags.length; i++) {
      const buf = fs.readFileSync(path.join(dir, `folio_${String((i % 500) + 1).padStart(4, '0')}.png`));
      bytesPng += buf.length;
      const im = await doc.embedPng(buf);
      const w = im.width * 72 / 300, h = im.height * 72 / 300; // 50.8 x 21.2 mm a 300 dpi
      const { x, y } = esquinaSupDer(pags[i], w, h);
      pags[i].drawImage(im, { x, y, width: w, height: h, opacity: 0.95, blendMode: BlendMode.Multiply });
    }
    return { bytesPngOrigen: bytesPng };
  },

  /** R-3: igual que R-2 pero JPEG sin alfa sobre fondo BLANCO: con Multiply el blanco es
   *  neutro (blanco x fondo = fondo), asi que no hace falta canal alfa. */
  async 'raster-unico-jpg'(L, doc) {
    const { BlendMode } = L;
    const dir = path.join(BASE, 'assets', 'por_pagina_jpg');
    const pags = doc.getPages();
    let bytesJpg = 0;
    for (let i = 0; i < pags.length; i++) {
      const buf = fs.readFileSync(path.join(dir, `folio_${String((i % 500) + 1).padStart(4, '0')}.jpg`));
      bytesJpg += buf.length;
      const im = await doc.embedJpg(buf);
      const w = im.width * 72 / 300, h = im.height * 72 / 300;
      const { x, y } = esquinaSupDer(pags[i], w, h);
      pags[i].drawImage(im, { x, y, width: w, height: h, blendMode: BlendMode.Multiply });
    }
    return { bytesJpgOrigen: bytesJpg };
  },

  /** Control: solo cargar y guardar (overhead de reescritura de pdf-lib sin folio). */
  async 'nada'() { return {}; },
};
