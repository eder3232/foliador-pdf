"use client";
import { useState } from "react";
import { FileUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { estadoArchivo } from "@/machine/foliador";
import { Foliador, useEnviar } from "./contexto";

export function ZonaCarga() {
  const enviar = useEnviar();
  const estado = Foliador.useSelector(estadoArchivo);
  const nombre = Foliador.useSelector(
    (s) => s.context.archivo?.nombre ?? s.context.seleccionado?.name,
  );
  const paginas = Foliador.useSelector((s) => s.context.archivo?.paginas);
  const error = Foliador.useSelector((s) =>
    s.context.archivo ? undefined : s.context.error,
  );
  const [encima, setEncima] = useState(false);

  const cargar = (archivo: File | undefined) => {
    if (archivo) enviar({ type: "ARCHIVO.CARGAR", archivo });
  };

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault();
        setEncima(false);
        cargar(e.dataTransfer.files[0]);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-colors",
        encima
          ? "border-primary bg-primary/5"
          : "border-border hover:bg-muted/50",
      )}
    >
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        data-testid="entrada-archivo"
        onChange={(e) => {
          cargar(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <FileUp className="size-6 text-muted-foreground" aria-hidden />
      {estado === "sinArchivo" && (
        <span className="text-sm">
          Suelta aquí un PDF o{" "}
          <span className="font-medium underline">elige un archivo</span>
        </span>
      )}
      {estado === "cargando" && (
        <span className="text-sm">Abriendo {nombre}…</span>
      )}
      {estado === "errorCarga" && (
        <span className="text-sm text-destructive" role="alert">
          {error} Elige otro archivo.
        </span>
      )}
      {paginas !== undefined && (
        <span className="text-sm">
          <span className="font-medium break-all">{nombre}</span>
          <span className="block text-muted-foreground">
            {paginas} {paginas === 1 ? "página" : "páginas"} · clic para cambiar
            de archivo
          </span>
        </span>
      )}
    </label>
  );
}
