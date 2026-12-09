"use client";
// Vista previa (ADR 0002 y 0003): pdf.js dibuja la página ya estampada por el worker.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Foliador, useEnviar } from "./contexto";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export default function Visor() {
  const enviar = useEnviar();
  const previa = Foliador.useSelector((s) => s.context.previa);
  const pagina = Foliador.useSelector((s) => s.context.pagina);
  const total = Foliador.useSelector((s) => s.context.archivo?.paginas ?? 0);
  const actualizando = Foliador.useSelector(
    (s) =>
      s.matches({ vistaPrevia: "esperando" }) ||
      s.matches({ vistaPrevia: "pidiendo" }),
  );
  const errorPrevia = Foliador.useSelector((s) => s.context.errorPrevia);
  const [zoom, setZoom] = useState<number | "ajustar">("ajustar");
  const [anchoDisponible, setAnchoDisponible] = useState(0);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = contenedorRef.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) =>
      setAnchoDisponible(e.contentRect.width),
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Dibuja en un canvas aparte y recién al terminar lo copia: sin parpadeo entre versiones.
  useEffect(() => {
    if (!previa || anchoDisponible === 0) return;
    let vivo = true;
    // pdf.js se queda con el buffer que recibe: se le pasa una copia.
    const carga = pdfjs.getDocument({ data: previa.slice() });
    let tarea: pdfjs.RenderTask | undefined;
    (async () => {
      const doc = await carga.promise;
      const p = await doc.getPage(1);
      if (!vivo) return;
      const base = p.getViewport({ scale: 1 });
      const escala =
        zoom === "ajustar" ? Math.min(anchoDisponible / base.width, 2) : zoom;
      const vp = p.getViewport({ scale: escala });
      const dpr = window.devicePixelRatio || 1;
      const temporal = document.createElement("canvas");
      temporal.width = Math.floor(vp.width * dpr);
      temporal.height = Math.floor(vp.height * dpr);
      tarea = p.render({
        canvas: temporal,
        canvasContext: temporal.getContext("2d")!,
        viewport: vp,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      await tarea.promise;
      const c = canvasRef.current;
      if (!vivo || !c) return;
      c.width = temporal.width;
      c.height = temporal.height;
      c.style.width = `${vp.width}px`;
      c.style.height = `${vp.height}px`;
      c.getContext("2d")!.drawImage(temporal, 0, 0);
    })().catch((e: unknown) => {
      const nombre = (e as Error).name;
      if (vivo && nombre !== "RenderingCancelledException") console.error(e);
    });
    return () => {
      vivo = false;
      tarea?.cancel();
      void carga.destroy();
    };
  }, [previa, zoom, anchoDisponible]);

  const ir = (indice: number) => enviar({ type: "PAGINA.IR", indice });
  const indiceZoom = zoom === "ajustar" ? -1 : ZOOMS.indexOf(zoom);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Página anterior"
          disabled={pagina <= 0}
          onClick={() => ir(pagina - 1)}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm tabular-nums" data-testid="pagina">
          Página {total ? pagina + 1 : 0} de {total}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Página siguiente"
          disabled={pagina >= total - 1}
          onClick={() => ir(pagina + 1)}
        >
          <ChevronRight />
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Alejar"
            disabled={indiceZoom === 0}
            onClick={() => setZoom(indiceZoom > 0 ? ZOOMS[indiceZoom - 1] : 1)}
          >
            <Minus />
          </Button>
          <Button variant="ghost" onClick={() => setZoom("ajustar")}>
            {zoom === "ajustar" ? "Ajustado" : `${Math.round(zoom * 100)} %`}
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Acercar"
            disabled={indiceZoom === ZOOMS.length - 1}
            onClick={() =>
              setZoom(indiceZoom >= 0 ? ZOOMS[indiceZoom + 1] : 1.25)
            }
          >
            <Plus />
          </Button>
        </div>
      </div>
      <div
        ref={contenedorRef}
        className="relative min-h-[50vh] flex-1 overflow-auto rounded-xl border bg-muted/40 p-0"
      >
        {/* Arriba y fijo: si quedara debajo de la página, no se vería. */}
        {errorPrevia && (
          <p
            role="alert"
            className="sticky top-0 left-0 z-10 m-2 rounded-lg border border-destructive/40 bg-background/95 p-3 text-sm text-destructive shadow"
          >
            No se pudo generar la vista previa: {errorPrevia}
          </p>
        )}
        {previa ? (
          <canvas
            ref={canvasRef}
            data-testid="vista-previa"
            className="mx-auto block bg-white shadow-sm"
          />
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {total
              ? "Preparando la vista previa…"
              : "Aquí verás cada página con su folio."}
          </p>
        )}
        {actualizando && previa && (
          <span className="absolute top-2 right-2 rounded bg-background/90 px-2 py-1 text-xs shadow">
            Actualizando…
          </span>
        )}
      </div>
    </div>
  );
}
