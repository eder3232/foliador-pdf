"use client";
// Elección de letra del manuscrito (spec 0005): la procedural o la del usuario.
import dynamic from "next/dynamic";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { estadisticas, perfilUsable } from "@/lib/folio/styles/manuscrito";
import type { FolioConfig } from "@/lib/folio/config";
import { ImportarLetra } from "@/components/letra/archivoLetra";
import { Selector } from "./campos";
import { Foliador, useEnviar } from "./contexto";

// Lee la dirección de la página: solo en el navegador.
const AbrirEnCelular = dynamic(
  () => import("@/components/letra/AbrirEnCelular"),
  {
    ssr: false,
  },
);

export function SeccionLetra({ deshabilitado }: { deshabilitado: boolean }) {
  const enviar = useEnviar();
  const letra = Foliador.useSelector((s) => s.context.config.letra);
  const perfil = Foliador.useSelector((s) => s.context.perfil);
  const usable = perfil !== undefined && perfilUsable(perfil);
  const faltan = perfil ? estadisticas(perfil).faltantes : [];
  const cambiar = (cambio: Partial<FolioConfig>) =>
    enviar({ type: "CONFIG.CAMBIAR", cambio });

  return (
    <>
      <Selector
        etiqueta="Letra"
        valor={letra}
        deshabilitado={deshabilitado}
        alCambiar={(v) => cambiar({ letra: v as FolioConfig["letra"] })}
        opciones={[
          { valor: "procedural", texto: "Procedural (una persona inventada)" },
          { valor: "propia", texto: "Mi letra", deshabilitada: !usable },
        ]}
      />
      {letra === "propia" && !usable && (
        <p
          role="status"
          data-testid="aviso-sin-letra"
          className="-mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"
        >
          {perfil
            ? `Tu letra está incompleta (faltan muestras de: ${faltan.join(", ")}): se usa la letra procedural.`
            : "No hay una letra guardada en este navegador: se usa la letra procedural."}
        </p>
      )}
      <details className="-mt-1 rounded-md border p-2 text-sm">
        <summary className="cursor-pointer select-none">
          {usable ? "Tu letra" : "Usar mi propia letra"}
        </summary>
        <div className="mt-3 grid gap-3">
          <Button variant="outline" asChild>
            <Link href="/letra">
              <PenLine aria-hidden />{" "}
              {perfil ? "Revisar mi letra" : "Escribir mi letra"}
            </Link>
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
