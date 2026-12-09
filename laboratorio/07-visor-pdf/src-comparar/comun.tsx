"use client";
// EXPERIMENTO TEMPORAL (ADR 0002): utilidades compartidas por los dos visores.
import { useEffect, useRef, useState } from "react";

export const ARCHIVOS = ["/comparar/geometria.pdf", "/comparar/largo-300.pdf"];
const MARGEN_PT = 20;
const CAJA_PT = { w: 90, h: 24 };

export type Metricas = {
  primeraPaginaMs: number | null;
  renders: number[];
  errores: string[];
};

export function useMetricas() {
  const [m, setM] = useState<Metricas>({
    primeraPaginaMs: null,
    renders: [],
    errores: [],
  });
  useEffect(() => {
    const original = console.error;
    console.error = (...args: unknown[]) => {
      const texto = args.map(String).join(" ");
      setM((p) => ({ ...p, errores: [...p.errores, texto.slice(0, 200)] }));
      original(...args);
    };
    const onErr = (e: ErrorEvent) =>
      setM((p) => ({ ...p, errores: [...p.errores, e.message] }));
    window.addEventListener("error", onErr);
    return () => {
      console.error = original;
      window.removeEventListener("error", onErr);
    };
  }, []);
  return [m, setM] as const;
}

/** Superposición: dibuja en un canvas propio una caja en la esquina superior derecha VISIBLE. */
export function Superposicion({
  anchoCss,
  altoCss,
  escala,
}: {
  anchoCss: number;
  altoCss: number;
  escala: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(anchoCss * dpr);
    c.height = Math.round(altoCss * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, anchoCss, altoCss);
    const x = anchoCss - (MARGEN_PT + CAJA_PT.w) * escala;
    const y = MARGEN_PT * escala;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgba(220, 40, 40, 0.35)";
    ctx.fillRect(x, y, CAJA_PT.w * escala, CAJA_PT.h * escala);
    ctx.fillStyle = "rgb(180, 0, 0)";
    ctx.font = `bold ${14 * escala}px sans-serif`;
    ctx.fillText("000123", x + 8 * escala, y + 17 * escala);
  }, [anchoCss, altoCss, escala]);
  return (
    <canvas
      ref={ref}
      style={{
        position: "absolute",
        inset: 0,
        width: anchoCss,
        height: altoCss,
        pointerEvents: "none",
      }}
    />
  );
}

export function Panel({
  titulo,
  archivo,
  setArchivo,
  pagina,
  setPagina,
  total,
  escala,
  setEscala,
  m,
  children,
}: {
  titulo: string;
  archivo: string;
  setArchivo: (a: string) => void;
  pagina: number;
  setPagina: (p: number) => void;
  total: number;
  escala: number;
  setEscala: (e: number) => void;
  m: Metricas;
  children: React.ReactNode;
}) {
  const prom = m.renders.length
    ? m.renders.reduce((a, b) => a + b, 0) / m.renders.length
    : 0;
  const estres = async () => {
    // Cambios rápidos de página y zoom sin esperar el render: provoca carreras.
    for (let i = 0; i < 25; i++) {
      setPagina(1 + (i % Math.max(1, total)));
      setEscala([0.75, 1, 1.5, 2][i % 4]);
      await new Promise((r) => setTimeout(r, 15));
    }
  };
  return (
    <div style={{ padding: 16, fontFamily: "system-ui", fontSize: 14 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700 }}>{titulo}</h1>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
        <select value={archivo} onChange={(e) => setArchivo(e.target.value)}>
          {ARCHIVOS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <button onClick={() => setPagina(Math.max(1, pagina - 1))}>◀</button>
        <span data-testid="pagina">
          {pagina} / {total}
        </span>
        <button onClick={() => setPagina(Math.min(total, pagina + 1))}>▶</button>
        <button onClick={() => setEscala(Math.max(0.5, escala - 0.25))}>−</button>
        <span>{Math.round(escala * 100)} %</span>
        <button onClick={() => setEscala(Math.min(3, escala + 0.25))}>+</button>
        <button onClick={estres} data-testid="estres">
          Prueba de estrés
        </button>
      </div>
      <pre data-testid="metricas" style={{ background: "#f4f4f4", padding: 8 }}>
        {JSON.stringify(
          {
            primeraPaginaMs: m.primeraPaginaMs,
            renders: m.renders.length,
            promedioRenderMs: Math.round(prom),
            errores: m.errores.length,
            ultimoError: m.errores.at(-1) ?? null,
          },
          null,
          1,
        )}
      </pre>
      {children}
    </div>
  );
}
