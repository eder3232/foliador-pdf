"use client";
// Folios de ejemplo con la letra capturada y la tinta real (spec 0005, punto 6): se ve el
// resultado antes de terminar. Usa solo los dígitos que ya tienen alguna muestra.
import { useEffect, useMemo, useRef } from "react";
import {
  DIGITOS,
  dibujarManuscritoPropio,
  prepararBanco,
  recorrerElecciones,
  type ImagenManuscrita,
  type PerfilLetra,
} from "@/lib/folio/styles/manuscrito";

const EJEMPLOS = ["127", "1045", "38", "2026", "999", "560", "4813"];

function ejemplosCon(disponibles: string[]): string[] {
  const con = EJEMPLOS.filter((n) =>
    [...n].every((d) => disponibles.includes(d)),
  );
  if (con.length >= 3 || disponibles.length === 0) return con;
  // Pocos dígitos todavía: números con los que haya.
  const extra = [0, 1, 2].map((k) =>
    Array.from(
      { length: Math.min(3, disponibles.length) },
      (_, i) => disponibles[(i + k) % disponibles.length],
    ).join(""),
  );
  // sin ceros a la izquierda, como un folio
  return [...new Set([...con, ...extra.map((n) => String(Number(n)))])].slice(
    0,
    4,
  );
}

function Folio({ imagen, texto }: { imagen: ImagenManuscrita; texto: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    c.width = imagen.w;
    c.height = imagen.h;
    const datos = new ImageData(imagen.w, imagen.h);
    for (let i = 0; i < imagen.alfa.length; i++) {
      datos.data[i * 4] = imagen.color[0];
      datos.data[i * 4 + 1] = imagen.color[1];
      datos.data[i * 4 + 2] = imagen.color[2];
      datos.data[i * 4 + 3] = imagen.alfa[i];
    }
    c.getContext("2d")!.putImageData(datos, 0, 0);
  }, [imagen]);
  // 300 ppp: 6 mm ≈ 71 px; se muestra al doble del tamaño real para apreciar la tinta.
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`Folio ${texto} con tu letra`}
      style={{ height: (imagen.h / 300) * 25.4 * 2 * 3.78 }}
    />
  );
}

export function VistaPreviaLetra({ perfil }: { perfil: PerfilLetra }) {
  const folios = useMemo(() => {
    const disponibles = DIGITOS.filter((d) =>
      perfil.muestras[d].some((m) => m),
    );
    const textos = ejemplosCon(disponibles);
    if (textos.length === 0) return [];
    const banco = prepararBanco(perfil);
    const elecciones = recorrerElecciones(7, banco, (i) => textos[i]);
    return textos.map((texto, i) => ({
      texto,
      imagen: dibujarManuscritoPropio(
        Number(texto),
        elecciones.next().value as number[],
        banco,
        40,
        6,
        "azul",
        7,
        i,
        textos.length,
      ),
    }));
  }, [perfil]);

  if (folios.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        Aquí verás folios de ejemplo con tu letra en cuanto escribas algunos
        números.
      </p>
    );
  }
  return (
    <div
      className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded border border-border bg-[#fffdf8] p-3"
      data-testid="vista-previa-letra"
    >
      {folios.map((f) => (
        <Folio key={f.texto} imagen={f.imagen} texto={f.texto} />
      ))}
    </div>
  );
}
