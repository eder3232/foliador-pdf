"use client";
// Exportar ("Enviar a mi PC") e importar el perfil de letra (spec 0005, puntos 8 y 9).
import { useId, useRef, useState, type DragEvent } from "react";
import { Upload } from "lucide-react";
import { Alert, Button } from "@eder3232/forge-ui/core";
import {
  estadisticas,
  perfilATexto,
  perfilDeTexto,
  type PerfilLetra,
} from "@/lib/folio/styles/manuscrito";
import { letraDelNavegador, NOMBRE_ARCHIVO } from "@/lib/letraPropia";

/**
 * En el celular abre el menú de compartir del sistema con el archivo; donde no se puede
 * (PC, o red local por http), lo descarga.
 */
export async function enviarPerfil(perfil: PerfilLetra): Promise<void> {
  const archivo = new File([perfilATexto(perfil)], NOMBRE_ARCHIVO, {
    type: "application/json",
  });
  if (navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: "Mi letra" });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      // si compartir falla por otra razón, se descarga
    }
  }
  const url = URL.createObjectURL(archivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = NOMBRE_ARCHIVO;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Elegir o soltar `mi-letra.foliador.json`; pregunta antes de reemplazar una letra guardada. */
export function ImportarLetra({
  alImportar,
}: {
  alImportar: (perfil: PerfilLetra) => void;
}) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [pendiente, setPendiente] = useState<PerfilLetra>();
  const [encima, setEncima] = useState(false);

  const aplicar = (perfil: PerfilLetra) => {
    if (!letraDelNavegador().guardar(perfil)) {
      setError(
        "Este navegador no permite guardar la letra (¿modo privado o almacenamiento lleno?).",
      );
      return;
    }
    setPendiente(undefined);
    alImportar(perfil);
  };

  const leer = async (archivo: File | undefined) => {
    if (!archivo) return;
    setError(undefined);
    setPendiente(undefined);
    const r = perfilDeTexto(await archivo.text());
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const actual = letraDelNavegador().leer();
    if (actual && estadisticas(actual).llenas > 0) setPendiente(r.perfil);
    else aplicar(r.perfil);
  };

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setEncima(false);
    void leer(e.dataTransfer.files[0]);
  };

  return (
    <div
      className={
        "grid gap-2 rounded border border-dashed p-2 " +
        (encima ? "border-primary bg-primary-soft" : "border-border")
      }
      onDragOver={(e) => {
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={soltar}
    >
      <input
        ref={entrada}
        id={id}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        aria-label="Archivo de mi letra"
        onChange={(e) => {
          void leer(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <Button
        variant="outlined"
        color="neutral"
        startIcon={<Upload />}
        onClick={() => entrada.current?.click()}
      >
        Importar mi letra
      </Button>
      <p className="text-caption text-muted-foreground">
        Elige o suelta aquí el archivo <code>{NOMBRE_ARCHIVO}</code>.
      </p>
      {error && <Alert severity="error">{error}</Alert>}
      {pendiente && (
        <Alert
          severity="warning"
          title="Ya hay una letra guardada en este navegador. ¿Reemplazarla?"
        >
          <div className="mt-1 flex gap-2">
            <Button variant="contained" onClick={() => aplicar(pendiente)}>
              Reemplazar
            </Button>
            <Button
              variant="outlined"
              color="neutral"
              onClick={() => setPendiente(undefined)}
            >
              Cancelar
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
