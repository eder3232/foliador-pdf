"use client";
// Zona de marca (spec 0006): la ficha de créditos de Hitagi, solo en esta página.
import { HitagiCredits } from "@eder3232/forge-ui/brand/hitagi";
import { CREDITOS } from "./creditos";

export function FichaHitagi({ version }: { version: string }) {
  return (
    <HitagiCredits
      appName="Foliador PDF"
      version={version}
      openSource={CREDITOS.filter((c) => c.paquete).map((c) => c.nombre)}
      className="rounded"
    />
  );
}
