// 04 - Folio SELLO RASTER en 500 paginas: XObject reutilizado vs imagen unica por pagina.
// Activos (python gen_assets.py): 40 PNG de digitos ~50x70 px + marco_sello.png (textura),
// y 500 sellos unicos 600x250 px (PNG RGBA y JPEG sobre blanco).
// Variantes (lib/estampar.mjs):
//   raster-reutilizado  41 imagenes incrustadas UNA vez; cada pagina = 5 drawImage
//   raster-unico-png    1 PNG RGBA distinto por pagina (pdf-lib: RGB Flate + SMask)
//   raster-unico-jpg    1 JPEG distinto por pagina, sin alfa, fondo blanco + Multiply
import fs from 'node:fs';
import path from 'node:path';
import { SALIDA } from './lib/comun.mjs';
import { correrTodo } from './lib/correr.mjs';

const combos = [
  ['raster-reutilizado', 'texto_500.pdf'],
  ['raster-unico-png', 'texto_500.pdf'],
  ['raster-unico-jpg', 'texto_500.pdf'],
  ['raster-reutilizado', 'escaneado_500.pdf'],
  ['raster-unico-png', 'escaneado_500.pdf'],
  ['raster-unico-jpg', 'escaneado_500.pdf'],
  ['raster-reutilizado', 'texto_500.pdf', '@cantoo/pdf-lib'],
  ['raster-unico-png', 'texto_500.pdf', '@cantoo/pdf-lib'],
  ['raster-reutilizado', 'texto_500.pdf', '@pdfme/pdf-lib'],
  ['raster-unico-png', 'texto_500.pdf', '@pdfme/pdf-lib'],
  // muestras pequenas para inspeccion visual
  ['raster-reutilizado', 'escaneado_500.pdf', 'pdf-lib', '--paginas', '3'],
  ['raster-unico-png', 'escaneado_500.pdf', 'pdf-lib', '--paginas', '3'],
  ['raster-unico-jpg', 'escaneado_500.pdf', 'pdf-lib', '--paginas', '3'],
];
const t = correrTodo('04_raster', combos);
fs.writeFileSync(path.join(SALIDA, 'tabla_04_raster.md'), t + '\n');
