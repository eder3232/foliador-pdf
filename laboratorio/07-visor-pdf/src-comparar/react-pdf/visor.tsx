"use client";
// EXPERIMENTO TEMPORAL (ADR 0002): visor con react-pdf.
import { useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { ARCHIVOS, Panel, Superposicion, useMetricas } from "../comun";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function VisorReactPdf() {
  const [archivo, setArchivo] = useState(ARCHIVOS[0]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [escala, setEscala] = useState(1);
  const [dim, setDim] = useState({ w: 0, h: 0 });
  const [m, setM] = useMetricas();
  const t0 = useRef(performance.now());
  const inicioRender = useRef(0);

  const cambiarPagina = (p: number) => {
    inicioRender.current = performance.now();
    setPagina(p);
  };
  const cambiarEscala = (e: number) => {
    inicioRender.current = performance.now();
    setEscala(e);
  };

  return (
    <Panel
      titulo="react-pdf"
      archivo={archivo}
      setArchivo={(a) => {
        t0.current = performance.now();
        setArchivo(a);
      }}
      pagina={pagina}
      setPagina={cambiarPagina}
      total={total}
      escala={escala}
      setEscala={cambiarEscala}
      m={m}
    >
      <Document
        file={archivo}
        suspense={false}
        onLoadSuccess={(d) => {
          (window as unknown as { cargas: number }).cargas =
            ((window as unknown as { cargas?: number }).cargas ?? 0) + 1;
          setTotal(d.numPages);
          cambiarPagina(1);
        }}
        onLoadError={(e) => console.error(e)}
      >
        <div style={{ position: "relative", display: "inline-block", border: "1px solid #ccc" }}>
          <Page
            pageNumber={pagina}
            scale={escala}
            renderTextLayer={false}
            renderAnnotationLayer={false}
            onRenderSuccess={(page) => {
              const vp = page.getViewport({ scale: escala });
              setDim({ w: vp.width, h: vp.height });
              const ms = performance.now() - inicioRender.current;
              setM((p) => ({
                ...p,
                primeraPaginaMs:
                  p.primeraPaginaMs ?? Math.round(performance.now() - t0.current),
                renders: [...p.renders, ms],
              }));
            }}
            onRenderError={(e) => console.error(e)}
          />
          {dim.w > 0 && <Superposicion anchoCss={dim.w} altoCss={dim.h} escala={escala} />}
        </div>
      </Document>
    </Panel>
  );
}
