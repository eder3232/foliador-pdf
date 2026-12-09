// Perfil de letra del usuario (spec 0005): 5 muestras por dígito capturadas en /letra.
// Formato de archivo `foliador-letra/1` (laboratorio 05): enteros en arreglos planos x,y,t,p.
import { z } from "zod";

export const FORMATO = "foliador-letra/1";
export const DIGITOS = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
] as const;
export type Digito = (typeof DIGITOS)[number];
export const MUESTRAS_POR_DIGITO = 5;
/** Mínimo para poder usar el perfil: con menos, la variación entre folios se nota repetida. */
export const MUESTRAS_MINIMAS = 3;
/** Un perfil real pesa 50–150 KB; más que esto no es un perfil. */
export const TAMANO_MAXIMO_BYTES = 2 * 1024 * 1024;

export type Dispositivo = "pen" | "touch" | "mouse";

/**
 * Un punto capturado. x, y en unidades de guía (1 = de la línea base a la guía superior;
 * y = 0 en la línea base, negativa hacia ARRIBA, como la pantalla). t en ms. p: presión 0–1
 * del lápiz, o -1 si el dispositivo no la da.
 */
export interface PuntoCaptura {
  x: number;
  y: number;
  t: number;
  p: number;
}

export interface Muestra {
  tipo: Dispositivo;
  trazos: PuntoCaptura[][];
}

export interface PerfilLetra {
  creado: string;
  actualizado: string;
  muestras: Record<Digito, (Muestra | null)[]>;
}

export function perfilVacio(ahora = new Date().toISOString()): PerfilLetra {
  const muestras = {} as PerfilLetra["muestras"];
  for (const d of DIGITOS) muestras[d] = Array(MUESTRAS_POR_DIGITO).fill(null);
  return { creado: ahora, actualizado: ahora, muestras };
}

// --- Archivo -------------------------------------------------------------------------------

const entero = z.number().int().min(-1_000_000).max(1_000_000_000);
const trazoCompacto = z
  .array(entero)
  .min(4)
  .max(4 * 5000)
  .refine((a) => a.length % 4 === 0, "Cada punto lleva x, y, t y p");
const muestraCompacta = z.object({
  tipo: z.enum(["pen", "touch", "mouse"]),
  trazos: z.array(trazoCompacto).min(1).max(30),
});
const archivoSchema = z.object({
  formato: z.literal(FORMATO),
  creado: z.string().max(40),
  actualizado: z.string().max(40),
  muestras: z.object(
    Object.fromEntries(
      DIGITOS.map((d) => [
        d,
        z.array(muestraCompacta.nullable()).max(MUESTRAS_POR_DIGITO),
      ]),
    ) as Record<Digito, z.ZodArray<z.ZodNullable<typeof muestraCompacta>>>,
  ),
});

function compactar(m: Muestra): z.infer<typeof muestraCompacta> {
  return {
    tipo: m.tipo,
    trazos: m.trazos
      .filter((tr) => tr.length > 0)
      .map((tr) =>
        tr.flatMap((q) => [
          Math.round(q.x * 1000),
          Math.round(q.y * 1000),
          Math.round(q.t),
          q.p < 0 ? -1 : Math.round(q.p * 1000),
        ]),
      ),
  };
}

function expandir(c: z.infer<typeof muestraCompacta>): Muestra {
  return {
    tipo: c.tipo,
    trazos: c.trazos.map((a) => {
      const tr: PuntoCaptura[] = [];
      for (let i = 0; i < a.length; i += 4) {
        tr.push({
          x: a[i] / 1000,
          y: a[i + 1] / 1000,
          t: a[i + 2],
          p: a[i + 3] < 0 ? -1 : a[i + 3] / 1000,
        });
      }
      return tr;
    }),
  };
}

/** Texto del archivo `mi-letra.foliador.json`. Los valores se redondean a milésimas y ms. */
export function perfilATexto(perfil: PerfilLetra): string {
  const muestras = {} as Record<
    Digito,
    (z.infer<typeof muestraCompacta> | null)[]
  >;
  for (const d of DIGITOS) {
    muestras[d] = perfil.muestras[d].map((m) =>
      m && m.trazos.some((t) => t.length) ? compactar(m) : null,
    );
  }
  return JSON.stringify({
    formato: FORMATO,
    creado: perfil.creado,
    actualizado: perfil.actualizado,
    unidades:
      "x,y: milésimas de la altura de guía (y=0 línea base, negativo hacia arriba); t: ms; p: presión ×1000 o -1",
    muestras,
  });
}

export type ResultadoLectura =
  { ok: true; perfil: PerfilLetra } | { ok: false; error: string };

/** Lee un archivo de perfil. Nunca lanza: lo que no sea un perfil válido vuelve como error. */
export function perfilDeTexto(texto: string): ResultadoLectura {
  if (texto.length > TAMANO_MAXIMO_BYTES) {
    return {
      ok: false,
      error: "El archivo es demasiado grande para ser un perfil de letra.",
    };
  }
  let dato: unknown;
  try {
    dato = JSON.parse(texto);
  } catch {
    return {
      ok: false,
      error: "El archivo no es un perfil de letra (no es JSON).",
    };
  }
  const r = archivoSchema.safeParse(dato);
  if (!r.success) {
    const formato = (dato as { formato?: unknown } | null)?.formato;
    return {
      ok: false,
      error:
        formato === FORMATO
          ? "El perfil de letra está dañado y no se puede usar."
          : "El archivo no es un perfil de letra del Foliador.",
    };
  }
  const perfil = perfilVacio(r.data.creado);
  perfil.actualizado = r.data.actualizado;
  for (const d of DIGITOS) {
    r.data.muestras[d].forEach(
      (m, i) => (perfil.muestras[d][i] = m ? expandir(m) : null),
    );
  }
  return { ok: true, perfil };
}

// --- Estadísticas --------------------------------------------------------------------------

const mediana = (xs: number[]) => {
  if (xs.length === 0) return undefined;
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

export function cajaDe(trazos: PuntoCaptura[][]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const tr of trazos) {
    for (const q of tr) {
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      y0 = Math.min(y0, q.y);
      y1 = Math.max(y1, q.y);
    }
  }
  return { x0, y0, x1, y1, ancho: x1 - x0, alto: y1 - y0 };
}

export const muestrasLlenas = (perfil: PerfilLetra, d: Digito): Muestra[] =>
  perfil.muestras[d].filter(
    (m): m is Muestra => m !== null && m.trazos.some((t) => t.length > 0),
  );

export interface Estadisticas {
  llenas: number;
  /** Altura típica de un dígito, en unidades de guía. */
  alturaMediana: number;
  /** Velocidad típica de escritura, en alturas de dígito por segundo (sin contar levantadas). */
  velocidadMediana: number;
  presionMediana: number;
  dispositivo: Dispositivo;
  /** Dígitos con menos de `MUESTRAS_MINIMAS` muestras. */
  faltantes: Digito[];
}

export function estadisticas(perfil: PerfilLetra): Estadisticas {
  const alturas: number[] = [];
  const presiones: number[] = [];
  const largosYTiempos: [number, number][] = [];
  const tipos: Record<Dispositivo, number> = { pen: 0, touch: 0, mouse: 0 };
  let llenas = 0;
  for (const d of DIGITOS) {
    for (const m of muestrasLlenas(perfil, d)) {
      llenas++;
      tipos[m.tipo]++;
      alturas.push(cajaDe(m.trazos).alto);
      let largo = 0;
      let tiempo = 0;
      for (const tr of m.trazos) {
        for (let i = 1; i < tr.length; i++)
          largo += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y);
        if (tr.length > 1) tiempo += tr[tr.length - 1].t - tr[0].t;
        for (const q of tr) if (q.p > 0) presiones.push(q.p);
      }
      largosYTiempos.push([largo, tiempo]);
    }
  }
  const altura = mediana(alturas) ?? 1;
  const velocidades = largosYTiempos
    .filter(([, t]) => t > 0)
    .map(([l, t]) => l / altura / (t / 1000));
  const dispositivo = (Object.keys(tipos) as Dispositivo[]).sort(
    (a, b) => tipos[b] - tipos[a],
  )[0];
  return {
    llenas,
    alturaMediana: altura > 0 ? altura : 1,
    velocidadMediana: mediana(velocidades) ?? 6,
    presionMediana: mediana(presiones) ?? 0.5,
    dispositivo,
    faltantes: DIGITOS.filter(
      (d) => muestrasLlenas(perfil, d).length < MUESTRAS_MINIMAS,
    ),
  };
}

export const perfilUsable = (perfil: PerfilLetra) =>
  estadisticas(perfil).faltantes.length === 0;
