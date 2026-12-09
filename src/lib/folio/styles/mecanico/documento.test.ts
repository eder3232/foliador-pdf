// Spec 0002: el sello de páginas seguidas lo hace la misma máquina, con tinta que se agota y
// se recarga en ciclos, y una deriva lenta de posición y giro.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CICLO_MAXIMO,
  CICLO_MINIMO,
  recorrerDocumento,
  type EstadoPagina,
} from "./documento";

const PAGINAS = 300;
function recorrido(semilla: number, desgaste: number): EstadoPagina[] {
  const g = recorrerDocumento(semilla, desgaste);
  return Array.from({ length: PAGINAS }, () => g.next().value as EstadoPagina);
}
const semilla = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const desgaste = fc.integer({ min: 0, max: 100 });

describe("documento del numerador", () => {
  it("la tinta queda entre 0,40 y 1, y se recarga cada 8 a 15 páginas", () => {
    fc.assert(
      fc.property(semilla, desgaste, (s, d) => {
        const estados = recorrido(s, d);
        for (const e of estados) {
          expect(e.tinta).toBeGreaterThanOrEqual(0.4);
          expect(e.tinta).toBeLessThanOrEqual(1);
        }
        const recargas = estados.flatMap((e, i) =>
          e.desdeRecarga === 0 ? [i] : [],
        );
        expect(recargas.length).toBeGreaterThan(PAGINAS / CICLO_MAXIMO - 2);
        for (let k = 1; k < recargas.length; k++) {
          const ciclo = recargas[k] - recargas[k - 1];
          expect(ciclo).toBeGreaterThanOrEqual(CICLO_MINIMO);
          expect(ciclo).toBeLessThanOrEqual(CICLO_MAXIMO);
        }
        // Entre recargas la tinta solo baja.
        for (let i = 1; i < estados.length; i++) {
          if (estados[i].desdeRecarga > 0)
            expect(estados[i].tinta).toBeLessThan(estados[i - 1].tinta);
        }
      }),
      { numRuns: 30 },
    );
  });

  it("la deriva queda dentro de ± el máximo y cambia poco entre páginas seguidas", () => {
    fc.assert(
      fc.property(semilla, desgaste, (s, d) => {
        const estados = recorrido(s, d);
        for (const eje of ["x", "y", "grados"] as const) {
          const v = estados.map((e) => e.variacion[eje]);
          for (const x of v) expect(Math.abs(x)).toBeLessThan(1);
          const salto = (lag: number) =>
            v.slice(lag).reduce((t, x, i) => t + Math.abs(x - v[i]), 0) /
            (v.length - lag);
          // Correlacionada: la página siguiente se parece más que una lejana.
          expect(salto(1)).toBeLessThan(0.75 * salto(40));
        }
      }),
      { numRuns: 30 },
    );
  });
});
