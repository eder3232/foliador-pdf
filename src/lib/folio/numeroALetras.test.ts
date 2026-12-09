// Protege el folio en letras en todo el rango: foliador-vite usaba una tabla fija que
// terminaba en 1300 y dejaba folios vacíos más allá.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { numeroALetras } from "./numeroALetras";

// Lector independiente (de letras a número) que sirve de oráculo para la ida y vuelta.
const VALORES: Record<string, number> = {
  CERO: 0,
  UN: 1,
  UNO: 1,
  DOS: 2,
  TRES: 3,
  CUATRO: 4,
  CINCO: 5,
  SEIS: 6,
  SIETE: 7,
  OCHO: 8,
  NUEVE: 9,
  DIEZ: 10,
  ONCE: 11,
  DOCE: 12,
  TRECE: 13,
  CATORCE: 14,
  QUINCE: 15,
  DIECISÉIS: 16,
  DIECISIETE: 17,
  DIECIOCHO: 18,
  DIECINUEVE: 19,
  VEINTE: 20,
  VEINTIÚN: 21,
  VEINTIUNO: 21,
  VEINTIDÓS: 22,
  VEINTITRÉS: 23,
  VEINTICUATRO: 24,
  VEINTICINCO: 25,
  VEINTISÉIS: 26,
  VEINTISIETE: 27,
  VEINTIOCHO: 28,
  VEINTINUEVE: 29,
  TREINTA: 30,
  CUARENTA: 40,
  CINCUENTA: 50,
  SESENTA: 60,
  SETENTA: 70,
  OCHENTA: 80,
  NOVENTA: 90,
  CIEN: 100,
  CIENTO: 100,
  DOSCIENTOS: 200,
  TRESCIENTOS: 300,
  CUATROCIENTOS: 400,
  QUINIENTOS: 500,
  SEISCIENTOS: 600,
  SETECIENTOS: 700,
  OCHOCIENTOS: 800,
  NOVECIENTOS: 900,
};

function letrasANumero(texto: string): number {
  let total = 0;
  let grupo = 0;
  for (const palabra of texto.split(" ")) {
    if (palabra === "Y") continue;
    if (palabra === "MILLÓN" || palabra === "MILLONES") {
      total += grupo * 1_000_000;
      grupo = 0;
    } else if (palabra === "MIL") {
      total += (grupo || 1) * 1000;
      grupo = 0;
    } else {
      const v = VALORES[palabra];
      if (v === undefined) throw new Error(`Palabra desconocida: ${palabra}`);
      grupo += v;
    }
  }
  return total + grupo;
}

describe("numeroALetras", () => {
  it("casos de referencia", () => {
    expect(numeroALetras(0)).toBe("CERO");
    expect(numeroALetras(1)).toBe("UNO");
    expect(numeroALetras(16)).toBe("DIECISÉIS");
    expect(numeroALetras(21)).toBe("VEINTIUNO");
    expect(numeroALetras(100)).toBe("CIEN");
    expect(numeroALetras(101)).toBe("CIENTO UNO");
    expect(numeroALetras(1000)).toBe("MIL");
    expect(numeroALetras(21_000)).toBe("VEINTIÚN MIL");
    expect(numeroALetras(1_000_000)).toBe("UN MILLÓN");
    expect(numeroALetras(31_100_001)).toBe(
      "TREINTA Y UN MILLONES CIEN MIL UNO",
    );
  });

  it("ida y vuelta en todo el rango", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999_999_999 }), (n) => {
        const texto = numeroALetras(n);
        expect(texto).toMatch(/^[A-ZÁÉÍÓÚ]+( [A-ZÁÉÍÓÚ]+)*$/);
        // "UN" y "VEINTIÚN" solo van delante de MIL o MILLÓN/MILLONES.
        expect(texto).not.toMatch(/(^| )(UN|VEINTIÚN)$/);
        expect(texto).not.toMatch(/UNO (MIL|MILLONES)/);
        expect(letrasANumero(texto)).toBe(n);
      }),
      { numRuns: 2000 },
    );
  });
});
