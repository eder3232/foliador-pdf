"use client";
// EXPERIMENTO TEMPORAL (ADR 0002): visor con pdfjs-dist directo.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ARCHIVOS, Panel, Superposicion, useMetricas } from "../comun";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function VisorPdfjs() {
  const [archivo, setArchivo] = useState(ARCHIVOS[0]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pagina, setPagina] = useState(1);
  const [escala, setEscala] = useState(1);
  const [dim, setDim] = useState({ w: 0, h: 0 });
  const [m, setM] = useMetricas();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tareaRef = useRef<RenderTask | null>(null);
  const t0 = useRef(0);

  // Carga del documento (se destruye al cambiar de archivo).
  useEffect(() => {
    let vivo = true;
    t0.current = performance.now();
    const carga = pdfjs.getDocument({ url: archivo });
    carga.promise.then(
      (d) => {
        if (!vivo) return;
        setDoc(d);
        setPagina(1);
      },
      // Al desmontar (p. ej. doble montaje de StrictMode) la carga se aborta: no es un error.
      (e) => vivo && console.error(e),
    );
    return () => {
      vivo = false;
      void carga.destroy();
    };
  }, [archivo]);

  // Render de la página: cancela el render anterior antes de empezar otro.
  useEffect(() => {
    if (!doc) return;
    let vivo = true;
    (async () => {
      tareaRef.current?.cancel();
      const inicio = performance.now();
      const page = await doc.getPage(pagina);
      if (!vivo) return;
      const vp = page.getViewport({ scale: escala });
      const dpr = window.devicePixelRatio || 1;
      const c = canvasRef.current!;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${vp.width}px`;
      c.style.height = `${vp.height}px`;
      const tarea = page.render({
        canvas: c,
        canvasContext: c.getContext("2d")!,
        viewport: vp,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      tareaRef.current = tarea;
      try {
        await tarea.promise;
        if (!vivo) return;
        setDim({ w: vp.width, h: vp.height });
        const ms = performance.now() - inicio;
        setM((p) => ({
          ...p,
          primeraPaginaMs:
            p.primeraPaginaMs ?? Math.round(performance.now() - t0.current),
          renders: [...p.renders, ms],
        }));
      } catch (e) {
        if ((e as Error).name !== "RenderingCancelledException") throw e;
      }
    })().catch((e) => console.error(e));
    return () => {
      vivo = false;
    };
  }, [doc, pagina, escala, setM]);

  return (
    <Panel
      titulo="pdfjs-dist directo"
      archivo={archivo}
      setArchivo={setArchivo}
      pagina={pagina}
      setPagina={setPagina}
      total={doc?.numPages ?? 0}
      escala={escala}
      setEscala={setEscala}
      m={m}
    >
      <div style={{ position: "relative", display: "inline-block", border: "1px solid #ccc" }}>
        <canvas ref={canvasRef} />
        {dim.w > 0 && <Superposicion anchoCss={dim.w} altoCss={dim.h} escala={escala} />}
      </div>
    </Panel>
  );
}
