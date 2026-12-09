// 05 - Validacion visual de mezcla y opacidad (pdf.js en Chrome headless + PDFium en Python).
// a) salida/05_costuras.pdf: un TRAZO de lapicero sintetico (50 tramos, ancho variable) dibujado
//    en 7 filas, cada una con una tecnica distinta, mitad sobre papel blanco y mitad sobre
//    texto negro + resaltado amarillo (para ver Multiply):
//      1. tramos con opacidad propia (ca variable), sin grupo     <- lo que hacen 03/V-A/V-B
//      2. idem dentro de un grupo de transparencia KNOCKOUT (/K true)
//      3. tramos con opacidad CONSTANTE 0.8 (aisla el efecto "costura" del de opacidad)
//      4. un solo contorno por trazo, opacidad constante           (referencia limpia)
//      5. tramos con opacidad propia que se SOLAPAN 15 %            (doble oscurecimiento)
//      6. tramos OPACOS (ca=1) con color aclarado hacia blanco segun la "densidad" + Multiply
//      7. idem 6 dentro de un grupo knockout
//      8. contorno base + 2do contorno "nucleo de presion" superpuesto (densidad sin costuras)
// b) Recortes ampliados de la esquina del folio en las muestras de 03/04.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PDFDocument, StandardFonts, rgb, PDFName } from 'pdf-lib';
import { BASE, SALIDA } from './lib/comun.mjs';
import { prng } from './lib/trazo.mjs';
import { renderizar } from './render.mjs';

const doc = await PDFDocument.create();
const pg = doc.addPage([595.28, 841.89]);
const f = await doc.embedFont(StandardFonts.Helvetica);
const AZUL = [0.1, 0.18, 0.62];

// fondo: mitad derecha con resaltado amarillo y texto negro
pg.drawRectangle({ x: 300, y: 40, width: 280, height: 760, color: rgb(1, 0.95, 0.35) });
for (let l = 0; l < 54; l++) pg.drawText('Texto negro del documento 0123456789 ABCDEF', { x: 300, y: 770 - l * 14, size: 11, font: f });

// trazo sintetico: 50 tramos, ancho 6..14 pt, opacidad 0.45..0.95 pseudoaleatoria suave
function trazo(y0, solape = 0) {
  const r = prng(42);
  const N = 50, pts = [], w = [], op = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push([40 + t * 520, y0 + 10 * Math.sin(t * Math.PI * 3)]);
    w.push(6 + 8 * Math.sin(Math.PI * t));
    op.push(0.7 + 0.25 * Math.sin(t * 17) * (0.6 + 0.4 * r()));
  }
  const segs = [];
  for (let i = 0; i < N; i++) {
    const n = (k) => {
      const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, N)];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      return [(-dy / L) * w[k] / 2, (dx / L) * w[k] / 2];
    };
    const [ax, ay] = n(i), [bx, by] = n(i + 1);
    let p0 = pts[i], p1 = pts[i + 1];
    if (solape) p1 = [p1[0] + (p1[0] - p0[0]) * solape, p1[1] + (p1[1] - p0[1]) * solape];
    segs.push({ pts: [[p0[0] + ax, p0[1] + ay], [p1[0] + bx, p1[1] + by], [p1[0] - bx, p1[1] - by], [p0[0] - ax, p0[1] - ay]], op: op[i] });
  }
  return segs;
}
const quad = (s) => s.pts.map((p, k) => `${p[0].toFixed(2)} ${p[1].toFixed(2)} ${k ? 'l' : 'm'}`).join(' ') + ' h f';

// ExtGState con nombre por opacidad (cuantizada a 2 decimales), Multiply
const gsRefs = new Map();
const gs = (op, recursos) => {
  const k = `G${Math.round(op * 100)}`;
  if (!gsRefs.has(k)) gsRefs.set(k, doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: Math.round(op * 100) / 100, BM: 'Multiply' })));
  recursos[k] = gsRefs.get(k);
  return `/${k} gs`;
};
const recPagina = {};
const grupoKnockout = (contenido, recursos, nombre) => {
  const ref = doc.context.register(doc.context.flateStream(contenido, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 595, 842],
    Group: { S: 'Transparency', K: true, I: true }, Resources: { ExtGState: recursos },
  }));
  pg.node.setXObject(PDFName.of(nombre), ref);
  return `q ${gs(1, recPagina)} /${nombre} Do Q\n`; // el grupo entero se compone con Multiply
};
const filas = [
  ['1. tramos con opacidad propia, sin grupo', (y) => { let s = `q ${AZUL.join(' ')} rg\n`; for (const g of trazo(y)) s += `${gs(g.op, recPagina)} ${quad(g)}\n`; return s + 'Q\n'; }],
  ['2. idem en grupo knockout /K true', (y) => { const rec = {}; let s = `${AZUL.join(' ')} rg\n`; for (const g of trazo(y)) s += `${gs(g.op, rec)} ${quad(g)}\n`; return grupoKnockout(s, rec, 'K2'); }],
  ['3. tramos con opacidad constante 0.8', (y) => { let s = `q ${AZUL.join(' ')} rg ${gs(0.8, recPagina)}\n`; for (const g of trazo(y)) s += quad(g) + '\n'; return s + 'Q\n'; }],
  ['4. un solo contorno, opacidad 0.8', (y) => {
    const t = trazo(y); const izq = [t[0].pts[0], ...t.map((g) => g.pts[1])]; const der = [t[0].pts[3], ...t.map((g) => g.pts[2])].reverse();
    return `q ${AZUL.join(' ')} rg ${gs(0.8, recPagina)}\n` + [...izq, ...der].map((p, k) => `${p[0].toFixed(2)} ${p[1].toFixed(2)} ${k ? 'l' : 'm'}`).join(' ') + ' h f\nQ\n';
  }],
  ['5. tramos con opacidad propia solapados 15 %', (y) => { let s = `q ${AZUL.join(' ')} rg\n`; for (const g of trazo(y, 0.15)) s += `${gs(g.op, recPagina)} ${quad(g)}\n`; return s + 'Q\n'; }],
  ['6. tramos opacos, color aclarado (densidad) + Multiply', (y) => {
    let s = `q ${gs(1, recPagina)}\n`;
    for (const g of trazo(y)) { const c = AZUL.map((v) => (1 - g.op * (1 - v)).toFixed(3)); s += `${c.join(' ')} rg ${quad(g)}\n`; }
    return s + 'Q\n';
  }],
  ['7. idem 6 en grupo knockout', (y) => {
    const rec = {}; let s = `${gs(1, rec)}\n`;
    for (const g of trazo(y)) { const c = AZUL.map((v) => (1 - g.op * (1 - v)).toFixed(3)); s += `${c.join(' ')} rg ${quad(g)}\n`; }
    return grupoKnockout(s, rec, 'K7');
  }],
  ['8. contorno base 0.6 + "nucleo de presion" (2do contorno de ancho ~ densidad) 0.5', (y) => {
    // densidad variable SIN costuras: no se teselan tramos; se superponen 2 contornos suaves.
    const t = trazo(y);
    const contorno = (escala) => {
      const izq = [], der = [];
      t.forEach((g, i) => {
        const k = escala(g.op);
        const [a, , , d] = g.pts, c = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
        izq.push([c[0] + (a[0] - c[0]) * k, c[1] + (a[1] - c[1]) * k]);
        der.push([c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k]);
      });
      return [...izq, ...der.reverse()].map((p, k) => `${p[0].toFixed(2)} ${p[1].toFixed(2)} ${k ? 'l' : 'm'}`).join(' ') + ' h f\n';
    };
    return `q ${AZUL.join(' ')} rg ${gs(0.6, recPagina)}\n${contorno(() => 1)}${gs(0.5, recPagina)}\n${contorno((op) => Math.max(0, (op - 0.55) / 0.4) * 0.8)}Q\n`;
  }],
];
let contenido = '';
filas.forEach(([titulo, fn], i) => {
  const y = 740 - i * 92;
  pg.drawText(titulo, { x: 40, y: y + 28, size: 10, font: f, color: rgb(0.8, 0, 0) });
  contenido += fn(y);
});
for (const [k, v] of Object.entries(recPagina)) pg.node.setExtGState(PDFName.of(k), v);
pg.node.addContentStream(doc.context.register(doc.context.flateStream(contenido)));
fs.writeFileSync(path.join(SALIDA, '05_costuras.pdf'), await doc.save());

// ---- render pdf.js (Chrome) ----
const trabajos = [{ pdf: 'salida/05_costuras.pdf', paginas: [1], escala: 3, nombre: 'render_05_costuras_pdfjs' }];
for (const m of ['bench_vector-optimizado_escaneado_500_pdf-lib_3p', 'bench_raster-reutilizado_escaneado_500_pdf-lib_3p',
  'bench_raster-unico-png_escaneado_500_pdf-lib_3p', 'bench_raster-unico-jpg_escaneado_500_pdf-lib_3p', 'bench_vector-ingenuo_texto_500_pdf-lib_3p']) {
  if (fs.existsSync(path.join(SALIDA, m + '.pdf'))) trabajos.push({ pdf: `salida/${m}.pdf`, paginas: [1], escala: 4, nombre: `render_05_${m.replace('bench_', '')}` });
}
const r = await renderizar(trabajos);
console.log('pdf.js', r.version, r.ok, (r.res ?? []).map((x) => `${x.nombre} ${x.w}x${x.h} ${x.msRender}ms`));

// ---- PDFium + recortes (Python) ----
const py = spawnSync('python', [path.join(BASE, 'recortes.py')], { encoding: 'utf8' });
console.log(py.stdout, py.stderr);
