// Lanza bench.mjs en un proceso Node nuevo por combinacion y arma una tabla markdown.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { BASE, registrar, MiB, KiB } from './comun.mjs';

export function correr(args, timeoutMs = 600000) {
  const r = spawnSync(process.execPath, ['--max-old-space-size=4096', path.join(BASE, 'bench.mjs'), ...args],
    { encoding: 'utf8', timeout: timeoutMs, cwd: BASE });
  if (r.error || r.status !== 0) {
    const err = r.error?.code === 'ETIMEDOUT' ? `TIMEOUT > ${timeoutMs / 1000}s` : (r.stderr || String(r.error)).split('\n').slice(0, 4).join(' ');
    return { args, error: err };
  }
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

export function tabla(filas) {
  const cab = '| variante | entrada | libreria | pags | entrada (MiB) | salida (MiB) | agregado total | agregado/pag | carga ms | estampa ms | guardar ms | total ms | RSS MiB |';
  const sep = '|' + '---|'.repeat(13);
  const lin = filas.map((r) => r.error
    ? `| ${r.args.join(' ')} | | | | | | ERROR: ${r.error} | | | | | | |`
    : `| ${r.variante} | ${r.entrada} | ${r.lib} | ${r.paginas} | ${MiB(r.bytesEntrada)} | ${MiB(r.bytesSalida)} | ${MiB(r.agregado)} MiB | ${KiB(r.agregadoPorPagina)} KiB | ${r.ms.carga} | ${r.ms.estampa} | ${r.ms.guardar} | ${r.ms.total} | ${r.rssMiB} |`);
  return [cab, sep, ...lin].join('\n');
}

export function correrTodo(clave, combinaciones) {
  const filas = [];
  for (const c of combinaciones) {
    process.stdout.write(`> node bench.mjs ${c.join(' ')} ... `);
    const r = correr(c);
    console.log(r.error ? `ERROR ${r.error}` : `${r.ms.total} ms, +${MiB(r.agregado)} MiB`);
    filas.push(r);
  }
  registrar(clave, { filas });
  const t = tabla(filas);
  console.log('\n' + t);
  return t;
}
