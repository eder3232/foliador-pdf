// Banco de pruebas de UNA corrida (se lanza en un proceso nuevo para medir limpio).
// Uso: node bench.mjs <variante> <entrada.pdf> [libreria] [--paginas N] [--conservar]
//   variante: ver lib/estampar.mjs (vector-ingenuo, vector-optimizado, vector-xobject,
//             raster-reutilizado, raster-unico-png, raster-unico-jpg, nada)
//   --paginas N : recorta el documento a N paginas antes de estampar (muestras pequenas)
//   --conservar : no borrar el PDF de salida aunque pese mas de 8 MiB
// Imprime una linea JSON con tiempos (ms), tamanos (bytes) y conteos.
import fs from 'node:fs';
import path from 'node:path';
import { ENTRADA, SALIDA, cargarLib, medir } from './lib/comun.mjs';
import { VARIANTES } from './lib/estampar.mjs';

const args = process.argv.slice(2);
const [variante, entrada, lib = 'pdf-lib'] = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] === '--paginas'));
const nPag = args.includes('--paginas') ? Number(args[args.indexOf('--paginas') + 1]) : null;
const conservar = args.includes('--conservar');

const L = await cargarLib(lib);
const bytesIn = fs.readFileSync(path.join(ENTRADA, entrada));
// OJO: doc.removePage() NO elimina los objetos huerfanos (el PDF sigue pesando lo mismo),
// por eso las muestras de N paginas se arman copiando paginas a un documento nuevo.
async function recortar(d) {
  if (!nPag) return d;
  const nuevo = await L.PDFDocument.create();
  const pags = await nuevo.copyPages(d, [...Array(nPag).keys()]);
  pags.forEach((p) => nuevo.addPage(p));
  return L.PDFDocument.load(await nuevo.save());
}
let [doc, tCarga] = await medir(() => L.PDFDocument.load(bytesIn));
doc = await recortar(doc);
const paginas = doc.getPageCount();

// Referencia: tamano del mismo documento re-guardado por la libreria SIN folio.
// (pdf-lib reescribe/recomprime al guardar, asi que el "overhead del folio" se mide contra esto)
let base = bytesIn.length;
if (nPag || variante !== 'nada') {
  const d2 = await recortar(await L.PDFDocument.load(bytesIn));
  base = (await d2.save()).length;
}

const [info, tEstampa] = await medir(() => VARIANTES[variante](L, doc));
const [out, tGuardar] = await medir(() => doc.save());
const heapMiB = +(process.memoryUsage().rss / 1048576).toFixed(0);

const slug = lib.replace(/[@/]/g, '_').replace(/^_/, '');
const nombre = `bench_${variante}_${path.basename(entrada, '.pdf')}_${slug}${nPag ? `_${nPag}p` : ''}.pdf`;
const f = path.join(SALIDA, nombre);
fs.writeFileSync(f, out);
const borrado = !conservar && out.length > 8 * 1048576;
if (borrado) fs.unlinkSync(f);

console.log(JSON.stringify({
  variante, entrada, lib, paginas,
  bytesEntrada: bytesIn.length, bytesBase: base, bytesSalida: out.length, agregado: out.length - base,
  agregadoPorPagina: Math.round((out.length - base) / paginas),
  ms: { carga: tCarga, estampa: tEstampa, guardar: tGuardar, total: tCarga + tEstampa + tGuardar },
  rssMiB: heapMiB, ...info, salida: borrado ? '(borrado tras medir)' : nombre,
}));
