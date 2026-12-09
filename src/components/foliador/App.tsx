"use client";
import dynamic from "next/dynamic";
import { BarraAcciones } from "./BarraAcciones";
import { Foliador } from "./contexto";
import { PanelConfig } from "./PanelConfig";
import { ZonaCarga } from "./ZonaCarga";

// pdf.js usa APIs del navegador: el visor se carga sin SSR.
const Visor = dynamic(() => import("./Visor"), { ssr: false });

export function App() {
  return (
    <Foliador.Provider>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 lg:flex-row">
        <aside className="flex w-full flex-col gap-4 lg:w-96 lg:shrink-0">
          <ZonaCarga />
          <PanelConfig />
        </aside>
        <section className="flex min-w-0 flex-1 flex-col gap-3 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
          <BarraAcciones />
          <Visor />
        </section>
      </div>
    </Foliador.Provider>
  );
}
