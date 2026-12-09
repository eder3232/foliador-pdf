"use client";
import { Download, Stamp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { estadoArchivo } from "@/machine/foliador";
import { Foliador, useEnviar } from "./contexto";

function descargar(bytes: Uint8Array, nombre: string) {
  const url = URL.createObjectURL(
    new Blob([bytes.slice()], { type: "application/pdf" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre.replace(/\.pdf$/i, "") + "-foliado.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function BarraAcciones() {
  const enviar = useEnviar();
  const estado = Foliador.useSelector(estadoArchivo);
  const progreso = Foliador.useSelector((s) => s.context.progreso);
  const resultado = Foliador.useSelector((s) => s.context.resultado);
  const nombre = Foliador.useSelector(
    (s) => s.context.archivo?.nombre ?? "documento.pdf",
  );
  const error = Foliador.useSelector((s) =>
    s.context.archivo ? s.context.error : undefined,
  );

  if (estado === "procesando" && progreso) {
    const pct = progreso.total ? (progreso.hechas / progreso.total) * 100 : 0;
    return (
      <div
        className="flex items-center gap-3 rounded-xl border p-3"
        data-testid="progreso"
      >
        <div className="grid flex-1 gap-1">
          <span className="text-sm tabular-nums">
            {progreso.fase === "abriendo" && "Abriendo el PDF…"}
            {progreso.fase === "foliando" &&
              `Foliando página ${progreso.hechas} de ${progreso.total}…`}
            {progreso.fase === "guardando" && "Guardando el PDF…"}
          </span>
          <Progress value={pct} />
        </div>
        <Button variant="outline" onClick={() => enviar({ type: "CANCELAR" })}>
          <X aria-hidden /> Cancelar
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
      <Button
        disabled={
          !(
            estado === "listo" ||
            estado === "terminado" ||
            estado === "errorProceso"
          )
        }
        variant={estado === "terminado" ? "outline" : "default"}
        onClick={() => enviar({ type: "PROCESAR" })}
      >
        <Stamp aria-hidden />{" "}
        {estado === "errorProceso" ? "Reintentar" : "Foliar documento"}
      </Button>
      {estado === "terminado" && resultado && (
        <Button
          onClick={() => descargar(resultado, nombre)}
          data-testid="descargar"
        >
          <Download aria-hidden /> Descargar PDF foliado
        </Button>
      )}
      {estado === "terminado" && (
        <span className="text-sm text-muted-foreground">
          Listo. Si cambias algo, vuelve a foliar.
        </span>
      )}
      {estado === "errorProceso" && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
