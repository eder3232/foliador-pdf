// Spec 0003: la misma persona hace el mismo alófono de cada dígito casi siempre (≥ 85 %),
// con cualquier cuidado de la letra: es lo que hace reconocible "su" 4 o "su" 7.
import fc from "fast-check";
import { expect, it } from "vitest";
import { azarDe } from "../../azar";
import { alofonos } from "./esqueletos";
import { elegirAlofono } from "./numero";
import { personaDe } from "./persona";

it("cada persona usa su forma preferida de cada dígito en al menos el 85 % de las veces", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 2 ** 32 - 1 }),
      fc.integer({ min: 0, max: 100 }),
      (semilla, cuidado) => {
        const persona = personaDe(semilla, cuidado);
        const r = azarDe(semilla, "prueba");
        for (const d of "0123456789") {
          if (alofonos(d).length === 1) continue;
          let iguales = 0;
          for (let k = 0; k < 400; k++)
            if (elegirAlofono(persona, d, r) === persona.alofono[d]) iguales++;
          expect(iguales / 400).toBeGreaterThanOrEqual(0.85);
        }
      },
    ),
    { numRuns: 30 },
  );
});
