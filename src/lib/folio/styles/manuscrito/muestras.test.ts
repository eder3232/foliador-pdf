// Spec 0005: con la letra propia, cada cifra sale de una muestra REAL de ese dígito, y la
// misma posición no repite muestra entre folios consecutivos.
import fc from "fast-check";
import { expect, it } from "vitest";
import { perfilDePrueba } from "../../../../../tests/ayuda/perfilDePrueba";
import type { Punto } from "./esqueletos";
import {
  construirNumeroPropio,
  prepararBanco,
  recorrerElecciones,
} from "./muestras";
import type { Digito } from "./perfil";

const banco = prepararBanco(perfilDePrueba(3));

/**
 * Forma de un dígito como recorrido: los trazos en orden, remuestreados a N puntos por
 * longitud de arco y llevados a caja de altura 1 (como el reconocedor "$1"). Respeta el
 * orden del trazo, así que un 3 no se confunde con un 8 aunque compartan puntos.
 */
const N = 64;
function recorrido(trazos: Punto[][]): Punto[] {
  const pts = trazos.flat();
  const acum = [0];
  for (let i = 1; i < pts.length; i++) {
    // el salto entre trazos cuenta como camino (lo hace la mano en el aire)
    acum.push(
      acum[i - 1] +
        Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
    );
  }
  const L = acum[acum.length - 1] || 1;
  const salida: Punto[] = [];
  let k = 0;
  for (let n = 0; n < N; n++) {
    const s = (L * n) / (N - 1);
    while (k < pts.length - 2 && acum[k + 1] < s) k++;
    const u = Math.min(
      1,
      Math.max(0, (s - acum[k]) / (acum[k + 1] - acum[k] || 1)),
    );
    salida.push([
      pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u,
      pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u,
    ]);
  }
  const xs = salida.map((p) => p[0]);
  const ys = salida.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const h = Math.max(...ys) - y0 || 1;
  return salida.map(([x, y]) => [(x - x0) / h, (y - y0) / h]);
}
const distancia = (a: Punto[], b: Punto[]) =>
  a.reduce(
    (suma, p, i) => suma + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]),
    0,
  ) / N;
const formaDe = (d: Digito, j: number): Punto[] =>
  recorrido(
    banco.muestras[d][j].trazos.map((t) =>
      t.pts.map(([x, y]): Punto => [x, -y]),
    ),
  );

it("cada cifra queda más cerca de las muestras de su dígito que de las de cualquier otro", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(..."0123456789"),
      fc.integer({ min: 0, max: 4 }),
      fc.integer({ min: 0, max: 100 }),
      fc.integer({ min: 0, max: 299 }),
      (d, j, cuidado, indice) => {
        const { trazos } = construirNumeroPropio(
          d,
          [j],
          banco,
          6,
          cuidado,
          9,
          indice,
          300,
        );
        const forma = recorrido(trazos.map((t) => t.pts));
        const cercania = (digito: string) =>
          Math.min(
            ...[0, 1, 2, 3, 4].map((k) =>
              distancia(forma, formaDe(digito as Digito, k)),
            ),
          );
        const propia = cercania(d);
        for (const otro of "0123456789") {
          if (otro !== d) expect(propia).toBeLessThan(cercania(otro));
        }
      },
    ),
    { numRuns: 40 },
  );
});

it("la misma posición no repite muestra entre folios consecutivos, ni dentro del número", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 999_000 }),
      fc.integer({ min: 0, max: 1000 }),
      (inicio, semilla) => {
        const texto = (i: number) => String(inicio + i);
        const gen = recorrerElecciones(semilla, banco, texto);
        let anterior: number[] | undefined;
        for (let i = 0; i < 30; i++) {
          const el = gen.next().value as number[];
          const t = texto(i);
          // dentro del número: un dígito repetido usa muestras distintas
          for (let a = 0; a < t.length; a++) {
            for (let b = a + 1; b < t.length; b++) {
              // Con 5 muestras y la del folio anterior vetada, caben 4 iguales sin repetir;
              // con más ("99999") se repite antes que copiar el folio anterior.
              const veces = [...t].filter((c) => c === t[a]).length;
              if (t[a] === t[b] && veces <= 4) expect(el[a]).not.toBe(el[b]);
            }
          }
          // entre consecutivos: mismo dígito en la misma posición (desde la derecha) cambia
          if (anterior) {
            const prev = texto(i - 1);
            for (let k = 1; k <= Math.min(t.length, prev.length); k++) {
              if (t[t.length - k] === prev[prev.length - k]) {
                expect(el[t.length - k]).not.toBe(anterior[prev.length - k]);
              }
            }
          }
          anterior = el;
        }
      },
    ),
    { numRuns: 40 },
  );
});
