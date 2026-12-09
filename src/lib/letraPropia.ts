// Perfil de letra propia en el almacenamiento del navegador (spec 0005). Separado de las
// plantillas: es más grande y es de la persona, no de una configuración. Nunca lanza.
import {
  perfilATexto,
  perfilDeTexto,
  type PerfilLetra,
} from "@/lib/folio/styles/manuscrito";
import type { Almacen } from "./plantillas";

export const CLAVE_LETRA = "foliador.letraPropia.v1";
export const NOMBRE_ARCHIVO = "mi-letra.foliador.json";

export interface LetraGuardada {
  leer(): PerfilLetra | undefined;
  guardar(perfil: PerfilLetra): boolean;
  borrar(): boolean;
}

export function crearLetraGuardada(
  almacen: (Almacen & Pick<Storage, "removeItem">) | undefined,
): LetraGuardada {
  const intentar = (f: () => void): boolean => {
    if (!almacen) return false;
    try {
      f();
      return true;
    } catch {
      return false;
    }
  };
  return {
    leer() {
      try {
        const texto = almacen?.getItem(CLAVE_LETRA);
        if (!texto) return undefined;
        const r = perfilDeTexto(texto);
        return r.ok ? r.perfil : undefined;
      } catch {
        return undefined;
      }
    },
    guardar: (perfil) =>
      intentar(() => almacen!.setItem(CLAVE_LETRA, perfilATexto(perfil))),
    borrar: () => intentar(() => almacen!.removeItem(CLAVE_LETRA)),
  };
}

export function letraDelNavegador(): LetraGuardada {
  try {
    return crearLetraGuardada(globalThis.localStorage);
  } catch {
    return crearLetraGuardada(undefined);
  }
}
