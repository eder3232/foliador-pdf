// Protege que el folio nunca salga de la hoja (bug de foliador-vite en esquinas derechas y
// con rotación) y que respete la distancia a los bordes cuando cabe.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ESQUINAS, PT_POR_CM } from "./config";
import { colocarFolio, semiEjesGirados } from "./layout";
import { geometriaVisible } from "./pageGeometry";

const rect = fc.record({
  x: fc.double({ min: -500, max: 500, noNaN: true }),
  y: fc.double({ min: -500, max: 500, noNaN: true }),
  width: fc.double({ min: 50, max: 2000, noNaN: true }),
  height: fc.double({ min: 50, max: 2000, noNaN: true }),
});
const pagina = rect.chain((mediaBox) =>
  fc.record({
    mediaBox: fc.constant(mediaBox),
    // CropBox: a veces igual, a veces dentro o desbordando el MediaBox.
    cropBox: fc.oneof(
      fc.constant(mediaBox),
      fc.record({
        x: fc.constant(mediaBox.x + 10),
        y: fc.constant(mediaBox.y + 20),
        width: fc.double({ min: 20, max: mediaBox.width * 1.5, noNaN: true }),
        height: fc.double({ min: 20, max: mediaBox.height * 1.5, noNaN: true }),
      }),
    ),
    rotate: fc.constantFrom(0, 90, 180, 270, -90, 450),
  }),
);
const tamano = fc.record({
  ancho: fc.double({ min: 1, max: 800, noNaN: true }),
  alto: fc.double({ min: 1, max: 100, noNaN: true }),
});
const opciones = fc.record({
  esquina: fc.constantFrom(...ESQUINAS),
  margenHorizontalCm: fc.double({ min: 0, max: 30, noNaN: true }),
  margenVerticalCm: fc.double({ min: 0, max: 30, noNaN: true }),
  rotacionGrados: fc.double({ min: -180, max: 180, noNaN: true }),
  variacionXCm: fc.double({ min: 0, max: 5, noNaN: true }),
  variacionYCm: fc.double({ min: 0, max: 5, noNaN: true }),
  variacionGrados: fc.double({ min: 0, max: 45, noNaN: true }),
});

const unidad = fc.double({ min: -1, max: 1, noNaN: true });
const variacion = fc.record({ x: unidad, y: unidad, grados: unidad });

describe("colocarFolio", () => {
  it("si el folio cabe, queda entero dentro de la hoja visible", () => {
    fc.assert(
      fc.property(pagina, tamano, opciones, variacion, (p, t, o, va) => {
        const g = geometriaVisible(p);
        const c = colocarFolio(g, t, o, va);
        const { su, sv } = semiEjesGirados(t, c.grados);
        const e = 1e-6;
        if (2 * su < g.ancho) {
          expect(c.u - su).toBeGreaterThanOrEqual(-e);
          expect(c.u + su).toBeLessThanOrEqual(g.ancho + e);
        } else expect(c.u).toBeCloseTo(g.ancho / 2);
        if (2 * sv < g.alto) {
          expect(c.v - sv).toBeGreaterThanOrEqual(-e);
          expect(c.v + sv).toBeLessThanOrEqual(g.alto + e);
        } else expect(c.v).toBeCloseTo(g.alto / 2);
      }),
    );
  });

  it("sin variación y con espacio, el borde del folio queda a la distancia pedida", () => {
    fc.assert(
      fc.property(pagina, tamano, opciones, (p, t, o) => {
        const g = geometriaVisible(p);
        const sinVariacion = {
          ...o,
          variacionXCm: 0,
          variacionYCm: 0,
          variacionGrados: 0,
        };
        const c = colocarFolio(g, t, sinVariacion, { x: 1, y: -1, grados: 1 });
        const { su, sv } = semiEjesGirados(t, c.grados);
        const mh = o.margenHorizontalCm * PT_POR_CM;
        const mv = o.margenVerticalCm * PT_POR_CM;
        fc.pre(mh + 2 * su <= g.ancho && mv + 2 * sv <= g.alto);
        const derecha = o.esquina.endsWith("Derecha");
        const arriba = o.esquina.startsWith("superior");
        expect(derecha ? g.ancho - (c.u + su) : c.u - su).toBeCloseTo(mh, 6);
        expect(arriba ? c.v - sv : g.alto - (c.v + sv)).toBeCloseTo(mv, 6);
      }),
    );
  });
});
