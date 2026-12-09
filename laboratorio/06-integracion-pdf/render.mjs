// Renderiza paginas de PDFs a PNG con pdf.js dentro de Chrome headless.
// Uso: node render.mjs <pdf relativo a esta carpeta> <paginas "1,2"> <escala> <nombre>
//      (o importar renderizar([...trabajos]) desde otro script)
import { ejecutarEnChrome } from './lib/navegador.mjs';

export async function renderizar(trabajos) {
  const q = encodeURIComponent(JSON.stringify(trabajos));
  return ejecutarEnChrome(`web/render.html?trabajos=${q}`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const [pdf, paginas = '1', escala = '1.5', nombre = 'render'] = process.argv.slice(2);
  const r = await renderizar([{ pdf, paginas: paginas.split(',').map(Number), escala: Number(escala), nombre }]);
  console.log(JSON.stringify(r, null, 2));
}
