// 00 - Estado de mantenimiento de pdf-lib y forks (npm + GitHub via `gh`, si esta disponible).
// Ademas revisa en el codigo instalado: formato de modulo, dependencias y si el bundle ESM
// del navegador es autocontenido (importable en un Worker sin bundler).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, registrar } from './lib/comun.mjs';

const PAQ = [
  { npm: 'pdf-lib', gh: 'Hopding/pdf-lib' },
  { npm: '@cantoo/pdf-lib', gh: 'cantoo-scribe/pdf-lib' },
  { npm: '@pdfme/pdf-lib', gh: 'pdfme/pdfme' }, // monorepo de pdfme: issues mezclan todo el proyecto
];
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

const filas = [];
for (const p of PAQ) {
  const v = JSON.parse(sh(`npm view ${p.npm} version license time dist.unpackedSize dependencies --json`) ?? '{}');
  const versiones = Object.entries(v.time ?? {}).filter(([k]) => !['created', 'modified'].includes(k) && !k.includes('-'));
  versiones.sort((a, b) => a[1].localeCompare(b[1]));
  const ultima = versiones.at(-1);
  const ult12m = versiones.filter(([, t]) => Date.now() - Date.parse(t) < 365 * 864e5).length;
  const gh = JSON.parse(sh(`gh api repos/${p.gh} --jq "{open_issues_count,pushed_at,stargazers_count,archived}"`) ?? 'null');
  const dir = path.join(BASE, 'node_modules', p.npm);
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const bundle = ['dist/pdf-lib.esm.min.js', 'dist/index.js'].map((f) => path.join(dir, f)).find(fs.existsSync);
  const importsDesnudos = bundle ? (fs.readFileSync(bundle, 'utf8').match(/^import .* from ["'][^./][^"']*["'];?$/gm) ?? []).length : null;
  filas.push({
    paquete: p.npm, version: v.version, licencia: v.license, ultimaEstable: ultima?.join(' '),
    versionesEstables12m: ult12m, dependencias: Object.keys(v.dependencies ?? {}).join(', '),
    tamanoDesempaquetadoMiB: +((v['dist.unpackedSize'] ?? 0) / 1048576).toFixed(1),
    tipoModulo: pj.type ?? 'commonjs+module', exports: !!pj.exports,
    bundleEsmAutocontenido: bundle ? (importsDesnudos === 0 ? `si (${path.basename(bundle)})` : `no: ${importsDesnudos} imports a paquetes (requiere bundler)`) : 'no hay',
    github: gh,
  });
}
console.table(filas.map(({ github, ...f }) => ({ ...f, issuesAbiertos: github?.open_issues_count, ultimoPush: github?.pushed_at?.slice(0, 10), estrellas: github?.stargazers_count })));
registrar('00_mantenimiento', { filas });
