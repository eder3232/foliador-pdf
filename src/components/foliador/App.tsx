"use client";
import dynamic from "next/dynamic";
import { BarraAcciones } from "./BarraAcciones";
import { Foliador } from "./contexto";
import { PanelConfig } from "./PanelConfig";
import { RecordarConfiguracion } from "./RecordarConfiguracion";
import { RecordarLetra } from "./RecordarLetra";
import { ZonaCarga } from "./ZonaCarga";

// pdf.js usa APIs del navegador: el visor se carga sin SSR.
const Visor = dynamic(() => import("./Visor"), { ssr: false });
// Las plantillas viven en localStorage: solo en el navegador.
const TarjetaPlantillas = dynamic(() => import("./TarjetaPlantillas"), {
  ssr: false,
});

export function App() {
  return (
    <Foliador.Provider>
      <RecordarConfiguracion />
      <RecordarLetra />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 lg:flex-row">
        <aside className="flex w-full flex-col gap-4 lg:w-[26rem] lg:shrink-0">
          <ZonaCarga />
          {/* El Inspector: las secciones de la configuración y, al final, las plantillas. */}
          <div className="rounded border border-border bg-card">
            <PanelConfig />
            <TarjetaPlantillas />
          </div>
        </aside>
        <section className="flex min-w-0 flex-1 flex-col gap-3 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
          <BarraAcciones />
          <Visor />
        </section>
      </div>
    </Foliador.Provider>
  );
}
