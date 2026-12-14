"use client";
import dynamic from "next/dynamic";

// La letra vive en localStorage y el lienzo usa Pointer Events: solo en el navegador.
export const PaginaLetra = dynamic(() => import("./CapturaLetra"), {
  ssr: false,
  loading: () => (
    <main className="mx-auto w-full max-w-4xl p-6 text-body text-muted-foreground">
      Cargando…
    </main>
  ),
});
