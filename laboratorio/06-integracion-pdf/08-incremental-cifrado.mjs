// 08 - Hallazgos adicionales que afectan la eleccion de libreria:
//  A) Guardado INCREMENTAL (@cantoo/pdf-lib): en lugar de reescribir todo el PDF, agrega
//     al final solo los objetos nuevos/modificados. Se mide sobre escaneado_500.pdf (139 MiB).
//  B) PDF CIFRADO con contrasena de propietario (permisos) y usuario vacia, caso comun en
//     documentos oficiales: que hace cada libreria al cargarlo, estamparlo y guardarlo.
// Todo se valida renderizando con pdf.js (Chrome headless) y comprobando pixeles azules.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ENTRADA, SALIDA, MiB, medir, registrar, cargarLib } from './lib/comun.mjs';
import { VARIANTES } from './lib/estampar.mjs';
import { renderizar } from './render.mjs';

const res = { incremental: [], cifrado: [] };

// ---------------- A) incremental ----------------
{
  const C = await cargarLib('@cantoo/pdf-lib');
  const orig = fs.readFileSync(path.join(ENTRADA, 'escaneado_500.pdf'));
  for (const modo of ['incremental', 'reescritura']) {
    const [doc, tCarga] = await medir(() => C.PDFDocument.load(orig, { forIncrementalUpdate: modo === 'incremental' }));
    const [, tEst] = await medir(async () => { await VARIANTES['vector-optimizado'](C, doc); await VARIANTES['raster-reutilizado'](C, doc); });
    const [out, tGuardar] = await medir(() => doc.save());
    const prefijoIntacto = modo === 'incremental' && Buffer.compare(Buffer.from(out.subarray(0, orig.length)), orig) === 0;
    const fila = { modo, bytesEntrada: orig.length, bytesSalida: out.length, agregado: out.length - orig.length, ms: { carga: tCarga, estampa: tEst, guardar: tGuardar }, prefijoOriginalIntacto: prefijoIntacto };
    console.log('A)', JSON.stringify(fila));
    res.incremental.push(fila);
    if (modo === 'incremental') {
      // conservamos SOLO el incremento para la prueba de render (el original pesa 139 MiB);
      // se reconstruye temporalmente el archivo completo para pdf.js y luego se borra
      fs.writeFileSync(path.join(SALIDA, 'tmp_08_incremental.pdf'), out);
    }
  }
}

// ---------------- B) cifrado ----------------
{
  const C = await cargarLib('@cantoo/pdf-lib');
  const base = await C.PDFDocument.create();
  const f = await base.embedFont(C.StandardFonts.Helvetica);
  for (let i = 0; i < 2; i++) {
    const p = base.addPage([595.28, 841.89]);
    p.drawText(`Documento cifrado (owner pwd, user pwd vacio) - pag ${i + 1}`, { x: 50, y: 700, size: 16, font: f });
  }
  base.encrypt({ ownerPassword: 'propietario', userPassword: '', permissions: { printing: 'highResolution', modifying: false, copying: false } });
  const cifrado = await base.save();
  fs.writeFileSync(path.join(ENTRADA, 'cifrado.pdf'), cifrado);
  console.log('B) PDF cifrado de prueba:', cifrado.length, 'bytes, /Encrypt presente:', Buffer.from(cifrado).includes('/Encrypt'));

  const intentos = [
    ['pdf-lib', {}],
    ['pdf-lib', { ignoreEncryption: true }],
    ['@cantoo/pdf-lib', {}],
    ['@cantoo/pdf-lib', { password: '' }],
    ['@pdfme/pdf-lib', {}],
    ['@pdfme/pdf-lib', { password: '' }],
  ];
  for (const [lib, opts] of intentos) {
    const L = await cargarLib(lib);
    const fila = { lib, opciones: JSON.stringify(opts) };
    try {
      const d = await L.PDFDocument.load(cifrado, opts);
      const fb = await d.embedFont(L.StandardFonts.HelveticaBold);
      d.getPages().forEach((p, i) => p.drawText(`FOLIO ${i + 1}`, { x: 440, y: 800, size: 18, font: fb, color: L.rgb(0, 0, 1) }));
      const out = await d.save();
      const nombre = `08_cifrado_${lib.replace(/[@/]/g, '_')}_${Object.keys(opts).join('-') || 'sinopciones'}.pdf`;
      fs.writeFileSync(path.join(SALIDA, nombre), out);
      Object.assign(fila, { carga: 'OK', salida: nombre, sigueCifrado: Buffer.from(out).includes('/Encrypt') });
    } catch (e) {
      Object.assign(fila, { carga: 'ERROR', error: String(e.message ?? e).slice(0, 140) });
    }
    console.log('B)', JSON.stringify(fila));
    res.cifrado.push(fila);
  }
}

// ---------------- render de validacion ----------------
const trabajos = [{ pdf: 'salida/tmp_08_incremental.pdf', paginas: [1, 500], escala: 1, nombre: 'render_08_incremental' }];
for (const c of res.cifrado.filter((c) => c.salida)) trabajos.push({ pdf: `salida/${c.salida}`, paginas: [1], escala: 1, nombre: `render_${c.salida.replace('.pdf', '')}` });
const r = await renderizar(trabajos);
console.log("render:", JSON.stringify((r.res ?? []).map((x) => x.error ? `${x.nombre}: ${x.error}` : x.nombre)));
res.render = r.res;
const py = spawnSync('python', ['-c', `
import sys, json, numpy as np
from PIL import Image
for n in json.loads(sys.argv[1]):
    try:
        a = np.asarray(Image.open(n).convert('RGB')).astype(int)
    except Exception as e:
        print(n, 'sin render'); continue
    azul = ((a[...,2] - a[...,0] > 60) & (a[...,2] - a[...,1] > 40)).sum()  # tinta azulada (con Multiply no es azul puro)
    negro = ((a.sum(axis=2) < 150)).sum()
    print(n.split('salida')[-1][1:], 'pix_azul_folio=', azul, 'pix_negro_texto=', negro)
`, JSON.stringify((r.res ?? []).map((x) => path.join(SALIDA, x.nombre)))], { encoding: 'utf8' });
console.log(py.stdout, py.stderr);
res.verificacionRender = py.stdout;
fs.unlinkSync(path.join(SALIDA, 'tmp_08_incremental.pdf'));
registrar('08_incremental_cifrado', res);
