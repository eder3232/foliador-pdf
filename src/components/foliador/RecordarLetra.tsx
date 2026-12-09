"use client";
import { useEffect } from "react";
import { CLAVE_LETRA, letraDelNavegador } from "@/lib/letraPropia";
import { Foliador } from "./contexto";

/**
 * Lleva a la máquina el perfil de letra guardado en este navegador (spec 0005), y lo vuelve
 * a leer si cambia en otra pestaña (por ejemplo, la de "Mi letra").
 */
export function RecordarLetra() {
  const actor = Foliador.useActorRef();
  useEffect(() => {
    const cargar = () =>
      actor.send({
        type: "PERFIL.CAMBIAR",
        perfil: letraDelNavegador().leer(),
      });
    cargar();
    const alCambiarOtraPestana = (e: StorageEvent) => {
      if (e.key === CLAVE_LETRA || e.key === null) cargar();
    };
    window.addEventListener("storage", alCambiarOtraPestana);
    return () => window.removeEventListener("storage", alCambiarOtraPestana);
  }, [actor]);
  return null;
}
