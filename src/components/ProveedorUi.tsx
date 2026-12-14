"use client";
// Densidad de forge-ui (spec 0006): compacta con mouse; en pantallas táctiles (celular, tablet)
// campos de 56px y deslizadores más grandes, sobre todo por /letra.
import { useSyncExternalStore, type ReactNode } from "react";
import { UiConfigProvider } from "@eder3232/forge-ui/core";

const TACTIL = "(pointer: coarse)";

function suscribir(avisar: () => void) {
  const consulta = window.matchMedia(TACTIL);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

export function ProveedorUi({ children }: { children: ReactNode }) {
  // En el servidor (y al hidratar) es compacta; React cambia a la táctil después, sin desajuste.
  const tactil = useSyncExternalStore(
    suscribir,
    () => window.matchMedia(TACTIL).matches,
    () => false,
  );
  return (
    <UiConfigProvider density={tactil ? "comfortable" : "compact"}>
      {children}
    </UiConfigProvider>
  );
}
