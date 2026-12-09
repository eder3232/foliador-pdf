// 07 - Factibilidad en navegador: pdf-lib + OffscreenCanvas dentro de un module Web Worker
// (Chrome headless real, sin bundler: se sirven los bundles ESM de node_modules).
// Ejecuta el pipeline completo sobre texto_500.pdf (500 paginas) con pdf-lib y @cantoo/pdf-lib,
// guarda los PDF resultantes y renderiza la pagina 1 con pdf.js para validar.
import fs from 'node:fs';
import path from 'node:path';
import { SALIDA, registrar, MiB } from './lib/comun.mjs';
import { ejecutarEnChrome } from './lib/navegador.mjs';
import { renderizar } from './render.mjs';

const n = Number(process.argv[2] ?? 500);
const r = await ejecutarEnChrome(`web/worker.html?pdf=entrada/texto_500.pdf&n=${n}`, { timeout: 300000 });
for (const x of r.res ?? []) {
  if (!x.ok) { console.log(x.lib, 'ERROR', x.error); continue; }
  console.log(`${x.lib}: ${x.paginas} pags, ${MiB(x.bytesEntrada)} -> ${MiB(x.bytesSalida)} MiB, tiempos ms`, x.tiempos,
    'total visto desde hilo:', x.msTotalVistoDesdeHilo, 'hilo principal:', x.hiloPrincipal);
}
console.log('entorno dentro del worker:', r.res?.[0]?.entorno);
registrar('07_worker', r);
const ok = (r.res ?? []).filter((x) => x.ok);
if (ok.length) {
  const rr = await renderizar([{ pdf: `salida/${ok[0].pdf}`, paginas: [1], escala: 2, nombre: 'render_07_worker' }]);
  console.log('render', rr.ok, rr.res?.[0]?.nombre);
  // los PDF de 500 paginas pesan ~2-3 MiB: se conservan solo si son pequenos
  for (const x of ok) { const f = path.join(SALIDA, x.pdf); if (fs.statSync(f).size > 4 * 1048576) fs.unlinkSync(f); }
}
