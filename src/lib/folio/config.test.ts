// Spec 0006: qué opciones salen «modificadas» en el Inspector y a qué vuelven al restablecerlas.
import fc from "fast-check";
import { expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  ESQUINAS,
  ESTILOS,
  VARIACION_POR_ESTILO,
  cambioDeEstilo,
  cambioRestablecer,
  esModificada,
  folioConfigSchema,
  valoresDeFabrica,
  type FolioConfig,
} from "./config";

const CLAVES = Object.keys(CONFIG_POR_DEFECTO) as (keyof FolioConfig)[];

const config: fc.Arbitrary<FolioConfig> = fc
  .record(
    {
      estilo: fc.constantFrom(...ESTILOS),
      esquina: fc.constantFrom(...ESQUINAS),
      margenHorizontalCm: fc.double({ min: 0, max: 30, noNaN: true }),
      margenVerticalCm: fc.constantFrom(0, 2, 2.5, 10),
      rotacionGrados: fc.integer({ min: -180, max: 180 }),
      variacionXCm: fc.constantFrom(0, 0.3, 0.4, 1),
      variacionYCm: fc.constantFrom(0, 0.2, 0.3, 1),
      variacionGrados: fc.constantFrom(0, 2, 3, 10),
      inicio: fc.integer({ min: 0, max: 999_999_999 }),
      prefijo: fc.constantFrom("", "N° "),
      desgaste: fc.integer({ min: 0, max: 100 }),
      letra: fc.constantFrom("procedural", "propia" as const),
    },
    { requiredKeys: [] },
  )
  .map((cambio) =>
    folioConfigSchema.parse({ ...CONFIG_POR_DEFECTO, ...cambio }),
  );

const aplicar = (c: FolioConfig, cambio: Partial<FolioConfig>) =>
  folioConfigSchema.parse({ ...c, ...cambio });

it("una opción sale modificada si y solo si difiere de su valor de fábrica con ese estilo", () => {
  fc.assert(
    fc.property(config, (c) => {
      const fabrica = {
        ...CONFIG_POR_DEFECTO,
        ...VARIACION_POR_ESTILO[c.estilo],
      };
      for (const k of CLAVES)
        expect(esModificada(c, k), k).toBe(c[k] !== fabrica[k]);
    }),
  );
});

it("un estilo recién elegido desde la configuración de fábrica solo tiene modificado el estilo", () => {
  for (const estilo of ESTILOS) {
    const c = aplicar(
      CONFIG_POR_DEFECTO,
      cambioDeEstilo(CONFIG_POR_DEFECTO, estilo, CONFIG_POR_DEFECTO.persona),
    );
    const modificadas = CLAVES.filter((k) => esModificada(c, k));
    expect(modificadas).toEqual(estilo === "digital" ? [] : ["estilo"]);
  }
});

it("restablecer deja sin modificar lo restablecido y no toca lo demás", () => {
  fc.assert(
    fc.property(
      config,
      fc.subarray(CLAVES.filter((k) => k !== "estilo")),
      (c, claves) => {
        const r = aplicar(c, cambioRestablecer(c, claves, 7));
        const restablecidas = new Set<keyof FolioConfig>(claves);
        for (const k of CLAVES)
          if (restablecidas.has(k)) expect(esModificada(r, k), k).toBe(false);
          else expect(r[k], k).toEqual(c[k]);
      },
    ),
  );
});

it("restablecer el estilo vuelve al de fábrica con su variación", () => {
  fc.assert(
    fc.property(config, (c) => {
      const r = aplicar(c, cambioRestablecer(c, ["estilo"], 7));
      expect(r.estilo).toBe(CONFIG_POR_DEFECTO.estilo);
      expect(r).toMatchObject(VARIACION_POR_ESTILO[CONFIG_POR_DEFECTO.estilo]);
      expect(valoresDeFabrica(r.estilo).estilo).toBe(r.estilo);
    }),
  );
});

it("al pasar al manuscrito escribe otra persona; quedarse en él no la cambia", () => {
  const digital = CONFIG_POR_DEFECTO;
  expect(cambioDeEstilo(digital, "manuscrito", 99).persona).toBe(99);
  const manuscrito = aplicar(digital, { estilo: "manuscrito" });
  expect(cambioDeEstilo(manuscrito, "manuscrito", 99).persona).toBeUndefined();
});
