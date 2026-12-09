// Utilidades compartidas por los scripts del experimento 06.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SALIDA = path.join(BASE, 'salida');
export const ENTRADA = path.join(BASE, 'entrada');
fs.mkdirSync(SALIDA, { recursive: true });
fs.mkdirSync(ENTRADA, { recursive: true });

/** Carga dinamicamente la libreria indicada: 'pdf-lib' | '@cantoo/pdf-lib' | '@pdfme/pdf-lib' */
export async function cargarLib(nombre = 'pdf-lib') {
  return import(nombre);
}

export const ms = (t0) => Math.round(performance.now() - t0);
export const MiB = (b) => (b / 1024 / 1024).toFixed(2);
export const KiB = (b) => (b / 1024).toFixed(1);

/** Mide una funcion async y devuelve [resultado, milisegundos]. */
export async function medir(fn) {
  const t0 = performance.now();
  const r = await fn();
  return [r, ms(t0)];
}

/** Agrega una fila de resultados a salida/resultados.json (para el INFORME). */
export function registrar(clave, datos) {
  const f = path.join(SALIDA, 'resultados.json');
  const todo = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  todo[clave] = { ...datos, fecha: new Date().toISOString() };
  fs.writeFileSync(f, JSON.stringify(todo, null, 2));
}

/** Numero de folio con ceros a la izquierda. */
export const folioTexto = (n, ancho = 3) => String(n).padStart(ancho, '0');
