import { App } from "@/components/foliador/App";

export default function Inicio() {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-7xl flex-wrap items-baseline gap-x-3 px-4 py-3">
          <h1 className="text-lg font-semibold">Foliador PDF</h1>
          <p className="text-sm text-muted-foreground">
            Numera cada hoja de tu PDF. El archivo no sale de tu navegador.
          </p>
        </div>
      </header>
      <App />
    </>
  );
}
