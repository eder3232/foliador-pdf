"use client";
import { useEffect } from "react";
import { plantillasDelNavegador } from "@/lib/plantillas";
import { Foliador } from "./contexto";

/**
 * Al hidratar (antes de que se pueda tocar nada), restaura la última configuración usada y
 * desde ahí guarda cada cambio, en el acto: si se cierra la pestaña enseguida, no se pierde.
 * Se monta con la app y no con la tarjeta de plantillas, que llega después (`ssr: false`) y
 * podría pisar cambios ya hechos.
 */
export function RecordarConfiguracion() {
  const actor = Foliador.useActorRef();
  useEffect(() => {
    const p = plantillasDelNavegador();
    const ultima = p.ultima();
    if (ultima) actor.send({ type: "CONFIG.CAMBIAR", cambio: ultima });
    let anterior = actor.getSnapshot().context.config;
    const sub = actor.subscribe((s) => {
      const c = s.context.config;
      if (c === anterior) return;
      anterior = c;
      p.guardarUltima(c);
    });
    return () => sub.unsubscribe();
  }, [actor]);
  return null;
}
