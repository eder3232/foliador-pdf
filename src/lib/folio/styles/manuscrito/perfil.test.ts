// Spec 0005: exportar e importar el perfil de letra da el mismo perfil; lo que no sea un
// perfil válido se rechaza con un mensaje, sin lanzar.
import fc from "fast-check";
import { expect, it } from "vitest";
import {
  DIGITOS,
  FORMATO,
  MUESTRAS_POR_DIGITO,
  perfilATexto,
  perfilDeTexto,
  perfilUsable,
  perfilVacio,
  type Muestra,
  type PerfilLetra,
} from "./perfil";

const milesima = (min: number, max: number) =>
  fc.integer({ min: min * 1000, max: max * 1000 }).map((n) => n / 1000);
const punto = fc.record({
  x: milesima(-1, 3),
  y: milesima(-2, 1),
  t: fc.integer({ min: 0, max: 60_000 }),
  p: fc.oneof(fc.constant(-1), milesima(0, 1)),
});
const muestra: fc.Arbitrary<Muestra> = fc.record({
  tipo: fc.constantFrom("pen", "touch", "mouse" as const),
  trazos: fc.array(fc.array(punto, { minLength: 1, maxLength: 12 }), {
    minLength: 1,
    maxLength: 3,
  }),
});
const perfil: fc.Arbitrary<PerfilLetra> = fc
  .array(fc.option(muestra, { nil: null }), {
    minLength: DIGITOS.length * MUESTRAS_POR_DIGITO,
    maxLength: DIGITOS.length * MUESTRAS_POR_DIGITO,
  })
  .map((todas) => {
    const p = perfilVacio("2026-12-09T10:00:00.000Z");
    DIGITOS.forEach((d, i) => {
      p.muestras[d] = todas.slice(
        i * MUESTRAS_POR_DIGITO,
        (i + 1) * MUESTRAS_POR_DIGITO,
      );
    });
    return p;
  });

it("todo perfil exportado se importa igual", () => {
  fc.assert(
    fc.property(perfil, (p) => {
      const leido = perfilDeTexto(perfilATexto(p));
      expect(leido).toEqual({ ok: true, perfil: p });
    }),
    { numRuns: 60 },
  );
});

it("lo que no es un perfil se rechaza con un mensaje claro, sin lanzar", () => {
  const valido = JSON.parse(perfilATexto(perfilVacio()));
  const casos: [string, RegExp][] = [
    ["{esto no es json", /no es JSON/],
    [JSON.stringify({ formato: "otra-cosa/1" }), /no es un perfil de letra/],
    [JSON.stringify([1, 2, 3]), /no es un perfil de letra/],
    [
      JSON.stringify({
        ...valido,
        muestras: {
          ...valido.muestras,
          "3": [{ tipo: "pen", trazos: [[1, 2, 3]] }],
        },
      }),
      /dañado/,
    ],
    ["x".repeat(3 * 1024 * 1024), /demasiado grande/],
  ];
  for (const [texto, error] of casos) {
    const r = perfilDeTexto(texto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(error);
  }
  expect(valido.formato).toBe(FORMATO);
});

it("un perfil se puede usar solo con al menos 3 muestras de cada dígito", () => {
  const m: Muestra = {
    tipo: "pen",
    trazos: [
      [
        { x: 0, y: 0, t: 0, p: 0.5 },
        { x: 0, y: -1, t: 100, p: 0.5 },
      ],
    ],
  };
  const p = perfilVacio();
  for (const d of DIGITOS) p.muestras[d] = [m, m, m, null, null];
  expect(perfilUsable(p)).toBe(true);
  p.muestras["7"] = [m, m, null, null, null];
  expect(perfilUsable(p)).toBe(false);
});
