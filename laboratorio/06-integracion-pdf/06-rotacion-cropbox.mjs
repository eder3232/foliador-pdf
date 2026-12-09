// 06 - /Rotate y CropBox desplazado: como colocar un folio "arriba a la derecha" TAL COMO SE VE.
// 1) Crea entrada/rotaciones.pdf con casos dificiles (ver CASOS).
// 2) Lo recarga (como haria la app) y estampa dos folios por pagina:
//      ROJO  = metodo INGENUO (getSize() + esquina sup-der del espacio de usuario, sin giro)
//      AZUL  = metodo CORRECTO (lib/visual.mjs: CropBox ∩ MediaBox + /Rotate)
// 3) Renderiza con pdf.js (Chrome headless) y PDFium (pypdfium2) y verifica por pixeles
//    que el azul quede en la esquina superior derecha visible.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFNumber } from 'pdf-lib';
import { BASE, ENTRADA, SALIDA, registrar } from './lib/comun.mjs';
import { visualDePagina } from './lib/visual.mjs';
import { renderizar } from './render.mjs';

const CASOS = [
  { nombre: 'rot0', rot: 0 },
  { nombre: 'rot90', rot: 90 },
  { nombre: 'rot180', rot: 180 },
  { nombre: 'rot270', rot: 270 },
  { nombre: 'crop-desplazado', rot: 0, media: [0, 0, 700, 1000], crop: [80, 120, 675, 962] },
  { nombre: 'rot90+crop', rot: 90, media: [0, 0, 700, 1000], crop: [80, 120, 675, 962] },
  { nombre: 'rot-heredado-270', rot: null, heredado: 270 },
  { nombre: 'mediabox-origen-negativo', rot: 0, media: [-300, -421, 295, 421] },
  { nombre: 'ctm-sin-restaurar', rot: 0, ctmSucio: true },
  { nombre: 'rot-negativo(-90)', rot: -90 },
  { nombre: 'crop-mayor-que-media', rot: 0, media: [0, 0, 595, 842], crop: [-50, -50, 700, 900] },
];

// ---------- 1) PDF de entrada ----------
async function crearEntrada() {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  for (const c of CASOS) {
    const [mx, my, mX, mY] = c.media ?? [0, 0, 595.28, 841.89];
    const pg = doc.addPage([mX - mx, mY - my]);
    pg.setMediaBox(mx, my, mX - mx, mY - my);
    if (c.crop) pg.setCropBox(c.crop[0], c.crop[1], c.crop[2] - c.crop[0], c.crop[3] - c.crop[1]);
    // contenido "original": rejilla, nombre del caso y marca de la esquina sup-der del espacio de usuario
    for (let y = my; y < mY; y += 50) pg.drawLine({ start: { x: mx, y }, end: { x: mX, y }, color: rgb(0.85, 0.85, 0.85), thickness: 0.5 });
    pg.drawText(`caso: ${c.nombre}  (texto en espacio de usuario)`, { x: mx + 100, y: my + (mY - my) / 2, size: 16, font: f });
    pg.drawText('esquina usuario sup-der', { x: mX - 200, y: mY - 20, size: 10, font: f, color: rgb(0.4, 0.4, 0.4) });
    if (c.crop) pg.drawRectangle({ x: c.crop[0], y: c.crop[1], width: c.crop[2] - c.crop[0], height: c.crop[3] - c.crop[1], borderColor: rgb(0, 0.6, 0), borderWidth: 2 });
    if (c.rot !== null) pg.setRotation(degrees(c.rot));
    if (c.heredado !== undefined) pg.node.delete(PDFName.of('Rotate'));
  }
  // /Rotate heredado: se define en el nodo raiz /Pages (las demas paginas tienen el suyo propio)
  const caso = CASOS.findIndex((c) => c.heredado !== undefined);
  doc.catalog.Pages().set(PDFName.of('Rotate'), PDFNumber.of(CASOS[caso].heredado));
  let bytes = await doc.save();
  // CTM sin restaurar: anadimos al final del content stream un "cm" que escala x2 sin q/Q
  const d2 = await PDFDocument.load(bytes);
  const i = CASOS.findIndex((c) => c.ctmSucio);
  const pg = d2.getPage(i);
  pg.node.addContentStream(d2.context.register(d2.context.flateStream('2 0 0 2 0 0 cm 0.9 0.5 0 rg 10 10 30 30 re f')));
  bytes = await d2.save();
  fs.writeFileSync(path.join(ENTRADA, 'rotaciones.pdf'), bytes);
  return bytes;
}

// ---------- 2) Estampado ----------
async function estampar(bytes) {
  const doc = await PDFDocument.load(bytes);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 20, TAM = 18;
  const info = [];
  doc.getPages().forEach((pg, i) => {
    const texto = `FOLIO ${String(i + 1).padStart(4, '0')}`;
    const fw = fb.widthOfTextAtSize(texto, TAM), fh = fb.heightAtSize(TAM, { descender: false });

    // ROJO: ingenuo (lo que sale "natural" con pdf-lib)
    const { width, height } = pg.getSize();
    pg.drawText(texto, { x: width - M - fw, y: height - M - fh, size: TAM, font: fb, color: rgb(1, 0, 0) });

    // AZUL: correcto
    const v = visualDePagina(pg);
    const o = v.aUsuario(v.W - M - fw, M + fh); // origen (linea base izquierda) en coords visuales
    pg.drawText(texto, { x: o.x, y: o.y, size: TAM, font: fb, color: rgb(0, 0, 1), rotate: degrees(v.rotacion) });
    // recuadro azul alrededor, tambien girado
    const r0 = v.aUsuario(v.W - M - fw - 4, M + fh + 5);
    pg.drawRectangle({ x: r0.x, y: r0.y, width: fw + 8, height: fh + 9, borderColor: rgb(0, 0, 1), borderWidth: 1.5, rotate: degrees(v.rotacion) });
    info.push({ caso: CASOS[i].nombre, rotate: v.rotacion, visible: [+v.W.toFixed(1), +v.H.toFixed(1)], getSize: [width, height] });
  });
  const out = await doc.save();
  fs.writeFileSync(path.join(SALIDA, '06_rotaciones_estampado.pdf'), out);
  return info;
}

const bytes = await crearEntrada();
const info = await estampar(bytes);
console.table(info);

// ---------- 3) Render + verificacion por pixeles ----------
const ESC = 1;
const r = await renderizar([{ pdf: 'salida/06_rotaciones_estampado.pdf', paginas: CASOS.map((_, i) => i + 1), escala: ESC, nombre: 'render_06_pdfjs' }]);
if (!r.ok) throw new Error(JSON.stringify(r));
const py = spawnSync('python', [path.join(BASE, 'verificar_rotacion.py'), String(CASOS.length), JSON.stringify(CASOS.map((c) => c.nombre))], { encoding: 'utf8' });
console.log(py.stdout, py.stderr);
registrar('06_rotacion', { info, verificacion: py.stdout });
