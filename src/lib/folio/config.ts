import { z } from "zod";
import {
  CUIDADO_POR_DEFECTO,
  TINTAS_LAPICERO,
  type TintaLapicero,
} from "./styles/manuscrito";
import {
  DESGASTE_MAXIMO,
  DESGASTE_MINIMO,
  DESGASTE_POR_DEFECTO,
  TINTAS,
  type Tinta,
} from "./styles/mecanico/perfiles";

/** 1 cm en puntos PDF. */
export const PT_POR_CM = 72 / 2.54;

export const ESQUINAS = [
  "superiorDerecha",
  "superiorIzquierda",
  "inferiorDerecha",
  "inferiorIzquierda",
] as const;
export type Esquina = (typeof ESQUINAS)[number];

export const FUENTES = [
  "helvetica",
  "helveticaNegrita",
  "courierNegrita",
] as const;
export type Fuente = (typeof FUENTES)[number];

export const CONTENIDOS = ["numero", "letras", "ambos"] as const;
export type Contenido = (typeof CONTENIDOS)[number];

export const ESTILOS = ["digital", "mecanico", "manuscrito"] as const;
export type Estilo = (typeof ESTILOS)[number];

const NOMBRES_TINTA = Object.keys(TINTAS) as [Tinta, ...Tinta[]];
const NOMBRES_TINTA_LAPICERO = Object.keys(TINTAS_LAPICERO) as [
  TintaLapicero,
  ...TintaLapicero[],
];

/** Mayor número que `numeroALetras` sabe escribir. */
export const FOLIO_MAXIMO = 999_999_999;

/**
 * Caracteres que las fuentes estándar del PDF (codificación WinAnsi) pueden dibujar.
 * Letras latinas básicas, dígitos, puntuación común, tildes, diéresis y ñ.
 */
const WIN_ANSI_SEGURO = /^[\x20-\x7EÀ-ÿ°ºª·–—]*$/;

export const folioConfigSchema = z.object({
  estilo: z.enum(ESTILOS),
  esquina: z.enum(ESQUINAS),
  /** Distancia del folio al borde lateral de la esquina elegida. */
  margenHorizontalCm: z.number().min(0).max(30),
  /** Distancia del folio al borde superior o inferior de la esquina elegida. */
  margenVerticalCm: z.number().min(0).max(30),
  /** Giro del folio, en grados, antihorario. */
  rotacionGrados: z.number().min(-180).max(180),
  /** Desplazamiento al azar por página: cada una toma un valor dentro de ± este máximo. */
  variacionXCm: z.number().min(0).max(5),
  variacionYCm: z.number().min(0).max(5),
  variacionGrados: z.number().min(0).max(45),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color en formato #rrggbb"),
  opacidad: z.number().min(0).max(100),
  tamanoPt: z.number().min(6).max(72),
  fuente: z.enum(FUENTES),
  inicio: z.number().int().min(0).max(FOLIO_MAXIMO),
  sentido: z.enum(["ascendente", "descendente"]),
  /** Cantidad mínima de dígitos (se completa con ceros a la izquierda); 0 = sin ceros. */
  digitos: z.number().int().min(0).max(9),
  contenido: z.enum(CONTENIDOS),
  prefijo: z
    .string()
    .max(30)
    .regex(
      WIN_ANSI_SEGURO,
      "El prefijo tiene caracteres que la fuente no puede dibujar",
    ),
  /** Numerador mecánico: tinta del sello. */
  tinta: z.enum(NOMBRES_TINTA),
  /** Numerador mecánico: cuánto se notan el uso y los defectos (0 = como nuevo, 100 = muy gastado). */
  desgaste: z.number().min(DESGASTE_MINIMO).max(DESGASTE_MAXIMO),
  /** Numerador mecánico: alto de los dígitos. */
  alturaDigitoMm: z.number().min(3).max(6),
  /** Manuscrito: semilla de la persona que escribe (su letra en todo el documento). */
  persona: z.number().int().min(0).max(4294967295),
  /** Manuscrito: 0 = letra muy prolija, 100 = apurada. */
  cuidado: z.number().min(0).max(100),
  tintaLapicero: z.enum(NOMBRES_TINTA_LAPICERO),
  /** Manuscrito: alto aproximado de los números (cada persona lo varía un poco). */
  alturaManuscritoMm: z.number().min(4).max(9),
  /** Manuscrito: letra procedural o la del usuario (spec 0005; el perfil vive aparte). */
  letra: z.enum(["procedural", "propia"]),
});

export type FolioConfig = z.infer<typeof folioConfigSchema>;

/** Cambio parcial, validado en el único punto de entrada (la máquina). */
export const cambioConfigSchema = folioConfigSchema.partial();
export type CambioConfig = z.infer<typeof cambioConfigSchema>;

export const CONFIG_POR_DEFECTO: FolioConfig = {
  estilo: "digital",
  esquina: "superiorDerecha",
  margenHorizontalCm: 3,
  margenVerticalCm: 2,
  rotacionGrados: 0,
  variacionXCm: 0,
  variacionYCm: 0,
  variacionGrados: 0,
  color: "#000000",
  opacidad: 100,
  tamanoPt: 12,
  fuente: "helveticaNegrita",
  inicio: 1,
  sentido: "ascendente",
  digitos: 0,
  contenido: "numero",
  prefijo: "",
  tinta: "violeta",
  desgaste: DESGASTE_POR_DEFECTO,
  alturaDigitoMm: 4,
  persona: 1,
  cuidado: CUIDADO_POR_DEFECTO,
  tintaLapicero: "azul",
  alturaManuscritoMm: 6,
  letra: "procedural",
};

/**
 * Variación con la que arranca cada estilo al elegirlo: el mecánico y el manuscrito simulan
 * a una persona, el digital queda fijo. El usuario puede cambiarla después.
 */
export const VARIACION_POR_ESTILO: Record<
  Estilo,
  Pick<FolioConfig, "variacionXCm" | "variacionYCm" | "variacionGrados">
> = {
  digital: { variacionXCm: 0, variacionYCm: 0, variacionGrados: 0 },
  mecanico: { variacionXCm: 0.3, variacionYCm: 0.2, variacionGrados: 2 },
  manuscrito: { variacionXCm: 0.4, variacionYCm: 0.3, variacionGrados: 3 },
};

/**
 * Valores de fábrica de cada opción con el estilo elegido (spec 0006): los de `CONFIG_POR_DEFECTO`,
 * salvo la variación, que es la del estilo. Así un mecánico recién elegido no aparece modificado.
 */
export function valoresDeFabrica(estilo: Estilo): FolioConfig {
  return { ...CONFIG_POR_DEFECTO, ...VARIACION_POR_ESTILO[estilo] };
}

/** La opción difiere de su valor de fábrica (los números, salvo errores de coma flotante). */
export function esModificada(
  config: FolioConfig,
  clave: keyof FolioConfig,
): boolean {
  const actual = config[clave];
  const fabrica = valoresDeFabrica(config.estilo)[clave];
  if (typeof actual === "number" && typeof fabrica === "number")
    return Math.abs(actual - fabrica) > 1e-9;
  return actual !== fabrica;
}

/**
 * Cambio al elegir un estilo: arranca con su variación típica y, al pasar al manuscrito, escribe
 * otra persona (`persona` es la semilla nueva que se le pasa).
 */
export function cambioDeEstilo(
  actual: FolioConfig,
  estilo: Estilo,
  persona: number,
): CambioConfig {
  return {
    estilo,
    ...VARIACION_POR_ESTILO[estilo],
    ...(estilo === "manuscrito" && actual.estilo !== "manuscrito"
      ? { persona }
      : {}),
  };
}

/**
 * Cambio que devuelve esas opciones a su valor de fábrica. Restablecer el estilo es elegir el de
 * fábrica, con su variación.
 */
export function cambioRestablecer(
  actual: FolioConfig,
  claves: readonly (keyof FolioConfig)[],
  persona: number,
): CambioConfig {
  const fabrica = valoresDeFabrica(actual.estilo);
  const cambio: CambioConfig = Object.fromEntries(
    claves.map((k) => [k, fabrica[k]]),
  );
  return claves.includes("estilo")
    ? {
        ...cambio,
        ...cambioDeEstilo(actual, CONFIG_POR_DEFECTO.estilo, persona),
      }
    : cambio;
}
