// Arnes para ejecutar paginas HTML en Chrome headless (sin paquetes nativos):
//  - levanta un servidor HTTP estatico sobre la carpeta del experimento
//    (necesario: los module workers y pdf.js no funcionan bien desde file://)
//  - la pagina devuelve resultados por POST: /guardar?nombre=x.png (binario) y /fin (JSON)
//  - lanza chrome.exe --headless=new y lo mata al recibir /fin o al vencer el timeout
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BASE, SALIDA } from './comun.mjs';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.pdf': 'application/pdf',
  '.png': 'image/png', '.json': 'application/json', '.map': 'application/json', '.wasm': 'application/wasm' };

function leerCuerpo(req) {
  return new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
}

/**
 * Abre `ruta` (relativa a BASE, con query) en Chrome headless y espera el POST /fin.
 * @returns {Promise<any>} el JSON enviado a /fin
 */
export async function ejecutarEnChrome(ruta, { timeout = 180000 } = {}) {
  let terminar;
  const fin = new Promise((ok) => (terminar = ok));
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'POST') {
      const cuerpo = await leerCuerpo(req);
      if (u.pathname === '/guardar') fs.writeFileSync(path.join(SALIDA, path.basename(u.searchParams.get('nombre'))), cuerpo);
      if (u.pathname === '/log') console.log('  [chrome]', cuerpo.toString());
      if (u.pathname === '/fin') terminar(JSON.parse(cuerpo.toString() || '{}'));
      res.end('ok');
      return;
    }
    const f = path.join(BASE, decodeURIComponent(u.pathname));
    if (!f.startsWith(BASE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', MIME[path.extname(f)] ?? 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/${ruta}`;
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'lab06-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${perfil}`, '--remote-debugging-port=0', url], { stdio: 'ignore' });
  const t = setTimeout(() => terminar({ error: 'timeout' }), timeout);
  const r = await fin;
  clearTimeout(t);
  chrome.kill();
  srv.close();
  await new Promise((ok) => setTimeout(ok, 500));
  try { fs.rmSync(perfil, { recursive: true, force: true }); } catch { /* chrome puede tener bloqueado algun archivo */ }
  return r;
}
