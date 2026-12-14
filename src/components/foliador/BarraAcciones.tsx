"use client";
import { Download, Stamp, X } from "lucide-react";
import { Alert, Button, LinearProgress } from "@eder3232/forge-ui/core";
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
        className="flex items-center gap-3 rounded border border-border bg-card p-3"
        data-testid="progreso"
      >
        <div className="grid flex-1 gap-1">
          <span className="text-body tabular-nums">
            {progreso.fase === "abriendo" && "Abriendo el PDF…"}
            {progreso.fase === "foliando" &&
              `Foliando página ${progreso.hechas} de ${progreso.total}…`}
            {progreso.fase === "guardando" && "Guardando el PDF…"}
          </span>
          <LinearProgress value={pct} aria-label="Progreso del foliado" />
        </div>
        <Button
          variant="outlined"
          color="neutral"
          startIcon={<X />}
          onClick={() => enviar({ type: "CANCELAR" })}
        >
          Cancelar
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded border border-border bg-card p-3">
      <Button
        disabled={
          !(
            estado === "listo" ||
            estado === "terminado" ||
            estado === "errorProceso"
          )
        }
        variant={estado === "terminado" ? "outlined" : "contained"}
        startIcon={<Stamp />}
        onClick={() => enviar({ type: "PROCESAR" })}
      >
        {estado === "errorProceso" ? "Reintentar" : "Foliar documento"}
      </Button>
      {estado === "terminado" && resultado && (
        <Button
          onClick={() => descargar(resultado, nombre)}
          variant="contained"
          startIcon={<Download />}
          data-testid="descargar"
        >
          Descargar PDF foliado
        </Button>
      )}
      {estado === "terminado" && (
        <span className="text-body text-muted-foreground">
          Listo. Si cambias algo, vuelve a foliar.
        </span>
      )}
      {estado === "errorProceso" && (
        <Alert severity="error" className="w-full">
          {error}
        </Alert>
      )}
    </div>
  );
}
