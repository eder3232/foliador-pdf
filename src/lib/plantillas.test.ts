// Spec 0004: las plantillas devuelven exactamente lo guardado, sobreviven a versiones
// anteriores y a datos dañados, y la app sigue si el navegador no deja guardar.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  ESQUINAS,
  ESTILOS,
  folioConfigSchema,
  type FolioConfig,
} from "@/lib/folio/config";
import { CLAVE, crearPlantillas, type Almacen } from "./plantillas";

function memoria(
  inicial: Record<string, string> = {},
): Almacen & { datos: Record<string, string> } {
  const datos = { ...inicial };
  return {
    datos,
    getItem: (k) => datos[k] ?? null,
    setItem: (k, v) => void (datos[k] = v),
  };
}

// JSON guarda -0 como 0: es el mismo valor para la app.
const sinCeroNegativo = (v: number) => v + 0;

const config: fc.Arbitrary<FolioConfig> = fc
  .record(
    {
      estilo: fc.constantFrom(...ESTILOS),
      esquina: fc.constantFrom(...ESQUINAS),
      margenHorizontalCm: fc
        .double({ min: 0, max: 30, noNaN: true })
        .map(sinCeroNegativo),
      rotacionGrados: fc
        .double({ min: -180, max: 180, noNaN: true })
        .map(sinCeroNegativo),
      color: fc.stringMatching(/^#[0-9a-f]{6}$/),
      inicio: fc.integer({ min: 0, max: 999_999_999 }),
      prefijo: fc.stringMatching(/^[A-Za-z° ]{0,20}$/),
      desgaste: fc.integer({ min: 0, max: 100 }),
      persona: fc.integer({ min: 0, max: 2 ** 32 - 1 }),
      cuidado: fc.integer({ min: 0, max: 100 }),
      tintaLapicero: fc.constantFrom("azul", "negro", "rojo" as const),
    },
    { requiredKeys: [] },
  )
  .map((cambio) =>
    folioConfigSchema.parse({ ...CONFIG_POR_DEFECTO, ...cambio }),
  );

it("toda configuración guardada se lee igual, como plantilla y como última usada", () => {
  fc.assert(
    fc.property(config, fc.stringMatching(/^[a-z]{1,12}$/), (c, nombre) => {
      const almacen = memoria();
      const a = crearPlantillas(almacen);
      expect(a.guardar(nombre, c)).toBe(true);
      expect(a.guardarUltima(c)).toBe(true);
      // Otra sesión (recargar la página): lee lo que quedó en el almacenamiento.
      const b = crearPlantillas(almacen);
      expect(b.leer(nombre)).toEqual(c);
      expect(b.ultima()).toEqual(c);
      expect(b.nombres()).toEqual([nombre]);
    }),
  );
});

describe("robustez", () => {
  it("una plantilla de una versión anterior se completa con los valores por defecto", () => {
    // Antes del manuscrito no existían `persona` ni `cuidado`.
    const vieja: Record<string, unknown> = { ...CONFIG_POR_DEFECTO };
    delete vieja.persona;
    delete vieja.cuidado;
    const almacen = memoria({
      [CLAVE]: JSON.stringify({
        plantillas: { vieja: { ...vieja, esquina: "inferiorIzquierda" } },
      }),
    });
    expect(crearPlantillas(almacen).leer("vieja")).toEqual({
      ...CONFIG_POR_DEFECTO,
      esquina: "inferiorIzquierda",
    });
  });

  it("las plantillas dañadas o fuera de rango se ignoran; las buenas siguen", () => {
    const almacen = memoria({
      [CLAVE]: JSON.stringify({
        ultima: { opacidad: 900 },
        plantillas: {
          buena: CONFIG_POR_DEFECTO,
          rango: { inicio: -5 },
          rara: "texto",
          nula: null,
        },
      }),
    });
    const p = crearPlantillas(almacen);
    expect(p.nombres()).toEqual(["buena"]);
    expect(p.leer("rango")).toBeUndefined();
    expect(p.ultima()).toBeUndefined();
    expect(
      crearPlantillas(memoria({ [CLAVE]: "{no es json" })).nombres(),
    ).toEqual([]);
  });

  it("si el navegador no deja leer ni guardar, nada lanza y se informa", () => {
    const bloqueado: Almacen = {
      getItem: () => {
        throw new DOMException("bloqueado", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("lleno", "QuotaExceededError");
      },
    };
    const p = crearPlantillas(bloqueado);
    expect(p.disponible).toBe(false);
    expect(p.guardar("x", CONFIG_POR_DEFECTO)).toBe(false);
    expect(p.nombres()).toEqual([]);
    expect(p.ultima()).toBeUndefined();
  });
});
