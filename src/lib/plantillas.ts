// Plantillas de configuración y última configuración usada, en el almacenamiento del navegador
// (spec 0004). Nunca lanza: si el navegador no deja guardar, la app sigue sin plantillas.
import {
  CONFIG_POR_DEFECTO,
  folioConfigSchema,
  type FolioConfig,
} from "@/lib/folio/config";

export const CLAVE = "foliador.plantillas.v1";
export const LARGO_MAXIMO_NOMBRE = 60;

export type Almacen = Pick<Storage, "getItem" | "setItem">;

interface Guardado {
  ultima?: unknown;
  plantillas: Record<string, unknown>;
}

/**
 * Completa con los valores por defecto (plantillas de versiones anteriores) y valida.
 * Lo que no sea una configuración válida se descarta.
 */
export function configDe(dato: unknown): FolioConfig | undefined {
  if (typeof dato !== "object" || dato === null || Array.isArray(dato))
    return undefined;
  const r = folioConfigSchema.safeParse({ ...CONFIG_POR_DEFECTO, ...dato });
  return r.success ? r.data : undefined;
}

export function normalizarNombre(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ").slice(0, LARGO_MAXIMO_NOMBRE);
}

export interface Plantillas {
  /** false si el navegador no permite guardar (modo privado, cuota llena, bloqueado). */
  readonly disponible: boolean;
  nombres(): string[];
  leer(nombre: string): FolioConfig | undefined;
  guardar(nombre: string, config: FolioConfig): boolean;
  eliminar(nombre: string): boolean;
  ultima(): FolioConfig | undefined;
  guardarUltima(config: FolioConfig): boolean;
}

export function crearPlantillas(almacen: Almacen | undefined): Plantillas {
  let disponible = almacen !== undefined;

  const leerTodo = (): Guardado => {
    try {
      const dato: unknown = JSON.parse(almacen?.getItem(CLAVE) ?? "null");
      if (typeof dato === "object" && dato !== null && "plantillas" in dato) {
        const { ultima, plantillas } = dato as {
          ultima?: unknown;
          plantillas: unknown;
        };
        if (
          typeof plantillas === "object" &&
          plantillas !== null &&
          !Array.isArray(plantillas)
        ) {
          return { ultima, plantillas: plantillas as Record<string, unknown> };
        }
        return { ultima, plantillas: {} };
      }
    } catch (e) {
      // JSON dañado: se empieza de cero. Si falla el acceso, no hay almacenamiento.
      if (!(e instanceof SyntaxError)) disponible = false;
    }
    return { plantillas: {} };
  };

  const escribir = (cambiar: (g: Guardado) => void): boolean => {
    if (!almacen) return false;
    const g = leerTodo();
    cambiar(g);
    try {
      almacen.setItem(CLAVE, JSON.stringify(g));
      disponible = true;
      return true;
    } catch {
      disponible = false;
      return false;
    }
  };

  // Probar el acceso una vez (en algunos navegadores leer ya lanza).
  leerTodo();

  return {
    get disponible() {
      return disponible;
    },
    nombres: () =>
      Object.entries(leerTodo().plantillas)
        .filter(([, c]) => configDe(c) !== undefined)
        .map(([n]) => n)
        .sort((a, b) => a.localeCompare(b, "es")),
    leer: (nombre) => configDe(leerTodo().plantillas[nombre]),
    guardar: (nombre, config) => {
      const n = normalizarNombre(nombre);
      if (!n) return false;
      return escribir((g) => (g.plantillas[n] = config));
    },
    eliminar: (nombre) => escribir((g) => delete g.plantillas[nombre]),
    ultima: () => configDe(leerTodo().ultima),
    guardarUltima: (config) => escribir((g) => (g.ultima = config)),
  };
}

/** Las del navegador, si hay acceso a `localStorage`. */
export function plantillasDelNavegador(): Plantillas {
  try {
    return crearPlantillas(globalThis.localStorage);
  } catch {
    return crearPlantillas(undefined);
  }
}
