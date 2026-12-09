// 03 - Folio MANUSCRITO VECTORIAL en 500 paginas: tamano agregado y tiempo.
// Folio de 3 digitos; cada digito = 1 trazo de 30-60 puntos; cada tramo = sub-path relleno
// con su propia opacidad (~130 sub-paths por pagina, ~66 000 en el documento).
// Variantes (lib/estampar.mjs):
//   vector-ingenuo    API publica drawSvgPath (1 ExtGState nuevo por sub-path)
//   vector-optimizado content stream crudo, 16 niveles de opacidad con ExtGState compartidos
//   vector-xobject    10 digitos x 4 variantes como Form XObject reutilizados
// Entradas: texto_500.pdf, escaneado_500.pdf (y texto_500_rescomp.pdf = /Resources compartido)
import fs from 'node:fs';
import path from 'node:path';
import { SALIDA } from './lib/comun.mjs';
import { correrTodo } from './lib/correr.mjs';

const combos = [
  ['nada', 'texto_500.pdf'],
  ['vector-ingenuo', 'texto_500.pdf'],
  ['vector-optimizado', 'texto_500.pdf'],
  ['vector-xobject', 'texto_500.pdf'],
  ['nada', 'escaneado_500.pdf'],
  ['vector-ingenuo', 'escaneado_500.pdf'],
  ['vector-optimizado', 'escaneado_500.pdf'],
  ['vector-xobject', 'escaneado_500.pdf'],
  // comparacion de librerias (mismo trabajo)
  ['vector-ingenuo', 'texto_500.pdf', '@cantoo/pdf-lib'],
  ['vector-optimizado', 'texto_500.pdf', '@cantoo/pdf-lib'],
  ['vector-ingenuo', 'texto_500.pdf', '@pdfme/pdf-lib'],
  ['vector-optimizado', 'texto_500.pdf', '@pdfme/pdf-lib'],
  // efecto colateral: todas las paginas comparten el mismo diccionario /Resources
  ['vector-ingenuo', 'texto_500_rescomp.pdf'],
  ['vector-optimizado', 'texto_500_rescomp.pdf'],
  // muestras pequenas para inspeccion visual
  ['vector-optimizado', 'escaneado_500.pdf', 'pdf-lib', '--paginas', '3'],
  ['vector-ingenuo', 'texto_500.pdf', 'pdf-lib', '--paginas', '3'],
];
const t = correrTodo('03_vector', combos);
fs.writeFileSync(path.join(SALIDA, 'tabla_03_vector.md'), t + '\n');
