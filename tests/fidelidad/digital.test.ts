// Fidelidad del estilo digital (spec 0001): estampa los fixtures con el código real y los
// relee con pdf.js. Protege los bugs de coordenadas de foliador-vite (eje Y, páginas
// rotadas, CropBox, folio fuera de la hoja), la numeración y los PDF protegidos.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONFIG_POR_DEFECTO,
  ESQUINAS,
  PT_POR_CM,
  type FolioConfig,
} from "@/lib/folio/config";
import {
  cargarPdf,
  estamparDocumento,
  estamparPaginaSuelta,
} from "@/lib/pdf/stamp";
import { leerPdf, type PaginaLeida, type TextoLeido } from "../ayuda/pdfjs";

const fixture = (nombre: string) =>
  new Uint8Array(fs.readFileSync(`tests/fixtures/${nombre}`));
const GEOMETRIA = fixture("geometria.pdf");

async function foliar(
  bytes: Uint8Array,
  cambios: Partial<FolioConfig>,
  semilla = 1,
) {
  const config = { ...CONFIG_POR_DEFECTO, ...cambios };
  const salida = await estamparDocumento(
    await cargarPdf(bytes),
    config,
    semilla,
  );
  return { salida, paginas: await leerPdf(salida) };
}

/** Las líneas del folio son las que empiezan con el prefijo de prueba. */
const PREFIJO = "F-";
const folios = (p: PaginaLeida) =>
  p.textos.filter((t) => t.texto.startsWith(PREFIJO));

// Ascendente y descendente de Helvetica-Bold (AFM: 718 / -207), la fuente por defecto,
// para medir la caja del texto leído.
const ASC = 0.718;
const DESC = 0.207;

describe("posición en páginas rotadas y recortadas", () => {
  for (const esquina of ESQUINAS) {
    it(`${esquina}: a 3 cm / 2 cm de los bordes de la página como se ve, y derecho`, async () => {
      const { paginas } = await foliar(GEOMETRIA, {
        esquina,
        prefijo: PREFIJO,
      });
      expect(paginas).toHaveLength(10);
      for (const [i, p] of paginas.entries()) {
        const [t] = folios(p);
        expect(t, `página ${i + 1}`).toBeDefined();
        const tam = t.tamano;
        const izquierda = t.u;
        const derecha = t.u + t.ancho;
        const arriba = t.v - ASC * tam;
        const abajo = t.v + DESC * tam;
        const ctx = `página ${i + 1} (${p.ancho.toFixed(0)}×${p.alto.toFixed(0)})`;
        expect(Math.abs(t.grados), ctx).toBeLessThan(0.01);
        if (esquina.endsWith("Derecha"))
          expect(p.ancho - derecha, ctx).toBeCloseTo(3 * PT_POR_CM, 0);
        else expect(izquierda, ctx).toBeCloseTo(3 * PT_POR_CM, 0);
        if (esquina.startsWith("superior"))
          expect(arriba, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
        else expect(p.alto - abajo, ctx).toBeCloseTo(2 * PT_POR_CM, 0);
      }
    });
  }
});

/** Esquinas del rectángulo del texto (como se ve), para comprobar que no sale de la hoja. */
function esquinasDelTexto(t: TextoLeido): [number, number][] {
  const rad = (t.grados * Math.PI) / 180;
  const dir = [Math.cos(rad), -Math.sin(rad)]; // a lo largo de la línea base (v hacia abajo)
  const arriba = [-Math.sin(rad), -Math.cos(rad)];
  const puntos: [number, number][] = [];
  for (const a of [0, t.ancho]) {
    for (const h of [-DESC * t.tamano, ASC * t.tamano]) {
      puntos.push([
        t.u + dir[0] * a + arriba[0] * h,
        t.v + dir[1] * a + arriba[1] * h,
      ]);
    }
  }
  return puntos;
}

describe("el folio nunca sale de la hoja", () => {
  it("texto en letras, girado, con variación y márgenes mínimos, en las esquinas derechas", async () => {
    for (const esquina of ["superiorDerecha", "inferiorDerecha"] as const) {
      const { paginas } = await foliar(GEOMETRIA, {
        esquina,
        prefijo: PREFIJO,
        contenido: "letras",
        inicio: 77_777,
        margenHorizontalCm: 0.2,
        margenVerticalCm: 0.2,
        rotacionGrados: 15,
        variacionXCm: 2,
        variacionYCm: 2,
        variacionGrados: 10,
      });
      for (const [i, p] of paginas.entries()) {
        const [t] = folios(p);
        expect(t.texto).toContain("SETENTA Y SIETE MIL SETECIENTOS");
        for (const [u, v] of esquinasDelTexto(t)) {
          expect(u, `página ${i + 1}`).toBeGreaterThanOrEqual(-0.5);
          expect(u, `página ${i + 1}`).toBeLessThanOrEqual(p.ancho + 0.5);
          expect(v, `página ${i + 1}`).toBeGreaterThanOrEqual(-0.5);
          expect(v, `página ${i + 1}`).toBeLessThanOrEqual(p.alto + 0.5);
        }
      }
    }
  });
});

describe("numeración", () => {
  const LARGO = fixture("largo-300.pdf");

  it("300 páginas en orden ascendente, desde el número inicial y con ceros", async () => {
    const { paginas } = await foliar(LARGO, {
      prefijo: PREFIJO,
      inicio: 5,
      digitos: 4,
    });
    expect(paginas.map((p) => folios(p)[0]?.texto)).toEqual(
      paginas.map((_, i) => `${PREFIJO}${String(5 + i).padStart(4, "0")}`),
    );
  });

  it("descendente: la última página lleva el número inicial", async () => {
    const { paginas } = await foliar(LARGO, {
      prefijo: PREFIJO,
      sentido: "descendente",
    });
    expect(paginas.map((p) => folios(p)[0]?.texto)).toEqual(
      paginas.map((_, i) => `${PREFIJO}${300 - i}`),
    );
  });

  it("ambos: número arriba y letras abajo, centrados entre sí", async () => {
    const { paginas } = await foliar(GEOMETRIA, {
      prefijo: PREFIJO,
      contenido: "ambos",
      inicio: 121,
    });
    const p = paginas[0];
    const numero = p.textos.find((t) => t.texto === `${PREFIJO}121`);
    const letras = p.textos.find((t) => t.texto === "CIENTO VEINTIUNO");
    expect(numero && letras).toBeTruthy();
    expect(letras!.v).toBeGreaterThan(numero!.v);
    expect(numero!.u + numero!.ancho / 2).toBeCloseTo(
      letras!.u + letras!.ancho / 2,
      1,
    );
  });
});

describe("apariencia y azar", () => {
  it("la opacidad elegida llega al PDF (0 % invisible, 100 % sin estado de opacidad)", async () => {
    const invisible = await foliar(GEOMETRIA, { opacidad: 0 });
    const media = await foliar(GEOMETRIA, { opacidad: 40 });
    const opaca = await foliar(GEOMETRIA, { opacidad: 100 });
    expect(invisible.paginas[0].opacidades).toContain(0);
    expect(media.paginas[0].opacidades).toContain(0.4);
    expect(opaca.paginas[0].opacidades).toEqual([]);
  });

  it("misma semilla, mismo resultado; otra semilla cambia la variación", async () => {
    const config = {
      prefijo: PREFIJO,
      variacionXCm: 1,
      variacionYCm: 1,
      variacionGrados: 5,
    };
    const posiciones = async (semilla: number) =>
      (await foliar(GEOMETRIA, config, semilla)).paginas.map(
        (p) => folios(p)[0],
      );
    const a = await posiciones(7);
    const b = await posiciones(7);
    const c = await posiciones(8);
    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
  });
});

it("la vista previa de cada página es la página del PDF final", async () => {
  const config = {
    ...CONFIG_POR_DEFECTO,
    prefijo: PREFIJO,
    esquina: "inferiorIzquierda" as const,
    variacionXCm: 1,
    variacionYCm: 1,
    variacionGrados: 8,
  };
  const semilla = 42;
  const final = await leerPdf(
    await estamparDocumento(await cargarPdf(GEOMETRIA), config, semilla),
  );
  const origen = await cargarPdf(GEOMETRIA);
  for (let i = 0; i < final.length; i++) {
    const { bytes } = await estamparPaginaSuelta(origen, i, config, semilla);
    const [previa] = await leerPdf(bytes);
    const a = folios(previa)[0];
    const b = folios(final[i])[0];
    expect(a.texto).toBe(b.texto);
    expect(Math.abs(a.u - b.u), `página ${i + 1}`).toBeLessThan(0.5);
    expect(Math.abs(a.v - b.v), `página ${i + 1}`).toBeLessThan(0.5);
    expect(Math.abs(a.grados - b.grados)).toBeLessThan(0.01);
  }
});

it("un PDF protegido con permisos se folia, sigue protegido y se abre", async () => {
  const { salida, paginas } = await foliar(fixture("cifrado.pdf"), {
    prefijo: PREFIJO,
  });
  expect(paginas.map((p) => folios(p)[0]?.texto)).toEqual([
    "F-1",
    "F-2",
    "F-3",
  ]);
  expect(new TextDecoder("latin1").decode(salida)).toContain("/Encrypt");
});
