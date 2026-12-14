"use client";
// Elección de letra del manuscrito (spec 0005): la procedural o la del usuario.
import dynamic from "next/dynamic";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { Alert, Button } from "@eder3232/forge-ui/core";
import { estadisticas, perfilUsable } from "@/lib/folio/styles/manuscrito";
import type { FolioConfig } from "@/lib/folio/config";
import { ImportarLetra } from "@/components/letra/archivoLetra";
import { FilaSelector, type Restablecible } from "./filas";
import { Foliador, useEnviar } from "./contexto";

// Lee la dirección de la página: solo en el navegador.
const AbrirEnCelular = dynamic(
  () => import("@/components/letra/AbrirEnCelular"),
  {
    ssr: false,
  },
);

export function SeccionLetra({
  deshabilitado,
  fila,
}: {
  deshabilitado: boolean;
  /** Modificado y restablecer de la fila «Letra». */
  fila: Restablecible;
}) {
  const enviar = useEnviar();
  const letra = Foliador.useSelector((s) => s.context.config.letra);
  const perfil = Foliador.useSelector((s) => s.context.perfil);
  const usable = perfil !== undefined && perfilUsable(perfil);
  const faltan = perfil ? estadisticas(perfil).faltantes : [];
  const cambiar = (cambio: Partial<FolioConfig>) =>
    enviar({ type: "CONFIG.CAMBIAR", cambio });

  return (
    <>
      <FilaSelector<FolioConfig["letra"]>
        etiqueta="Letra"
        valor={letra}
        deshabilitado={deshabilitado}
        alCambiar={(v) => cambiar({ letra: v })}
        opciones={[
          { value: "procedural", label: "Procedural (una persona inventada)" },
          { value: "propia", label: "Mi letra", disabled: !usable },
        ]}
        {...fila}
      />
      {letra === "propia" && !usable && (
        <Alert severity="warning" role="status" data-testid="aviso-sin-letra">
          {perfil
            ? `Tu letra está incompleta (faltan muestras de: ${faltan.join(", ")}): se usa la letra procedural.`
            : "No hay una letra guardada en este navegador: se usa la letra procedural."}
        </Alert>
      )}
      <details className="rounded border border-border text-body">
        <summary className="cursor-pointer px-3 py-2 select-none hover:bg-state-hover">
          {usable ? "Tu letra" : "Usar mi propia letra"}
        </summary>
        <div className="grid gap-3 px-3 pt-1 pb-3">
          <Button
            variant="outlined"
            color="neutral"
            startIcon={<PenLine />}
            render={<Link href="/letra" />}
          >
            {perfil ? "Revisar mi letra" : "Escribir mi letra"}
          </Button>
          <AbrirEnCelular />
          <ImportarLetra
            alImportar={(p) => {
              enviar({ type: "PERFIL.CAMBIAR", perfil: p });
              if (perfilUsable(p)) cambiar({ letra: "propia" });
            }}
          />
        </div>
      </details>
    </>
  );
}
