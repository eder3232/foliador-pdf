// 01 - Genera los PDF de ENTRADA para medir overhead realista.
//   entrada/texto_500.pdf        500 paginas A4 con ~48 lineas de texto (Helvetica)
//   entrada/texto_500_rescomp.pdf igual, pero TODAS las paginas comparten un mismo
//                                diccionario /Resources (caso que existe en PDFs de
//                                algunos generadores; sirve para detectar efectos colaterales)
//   entrada/escaneado_500.pdf    500 paginas A4, cada una con su JPEG 150 dpi incrustado
//                                (10 JPEG distintos, pero incrustados por separado en cada
//                                pagina, como un escaneo real)
// Requiere haber corrido antes:  python gen_assets.py
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, PDFName } from 'pdf-lib';
import { ENTRADA, MiB, medir } from './lib/comun.mjs';

const N = Number(process.argv[2] ?? 500);
const A4 = [595.28, 841.89];
const LOREM =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ';

async function texto(compartirRecursos = false) {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  let recursosRef = null;
  for (let p = 0; p < N; p++) {
    const pg = doc.addPage(A4);
    pg.drawText(`Expediente de prueba - pagina ${p + 1}`, { x: 60, y: 790, size: 14, font: f });
    for (let l = 0; l < 48; l++) {
      const desde = (p * 7 + l * 13) % 60;
      pg.drawText((LOREM + LOREM).slice(desde, desde + 92), { x: 60, y: 760 - l * 14.5, size: 10, font: f, color: rgb(0.1, 0.1, 0.1) });
    }
    if (compartirRecursos) {
      // fuerza que todas las paginas apunten al MISMO objeto /Resources
      const res = pg.node.get(PDFName.of('Resources'));
      if (!recursosRef) recursosRef = doc.context.register(res);
      pg.node.set(PDFName.of('Resources'), recursosRef);
    }
  }
  return doc.save();
}

async function escaneado() {
  const doc = await PDFDocument.create();
  const dir = path.join(ENTRADA, 'scans');
  const jpgs = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).map((f) => fs.readFileSync(path.join(dir, f)));
  for (let p = 0; p < N; p++) {
    const img = await doc.embedJpg(jpgs[p % jpgs.length]); // incrustado nuevo en cada pagina
    const pg = doc.addPage(A4);
    pg.drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
  }
  return doc.save();
}

for (const [nombre, fn] of [
  ['texto_500.pdf', () => texto(false)],
  ['texto_500_rescomp.pdf', () => texto(true)],
  ['escaneado_500.pdf', escaneado],
]) {
  const [bytes, t] = await medir(fn);
  fs.writeFileSync(path.join(ENTRADA, nombre), bytes);
  console.log(`${nombre}: ${N} pags, ${MiB(bytes.length)} MiB, generado en ${t} ms`);
}
