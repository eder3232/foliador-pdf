import Link from "next/link";
import { App } from "@/components/foliador/App";

export default function Inicio() {
  return (
    <>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-baseline gap-x-3 px-4 py-3">
          <h1 className="text-title">Foliador PDF</h1>
          <p className="text-body text-muted-foreground">
            Numera cada hoja de tu PDF. El archivo no sale de tu navegador.
          </p>
        </div>
      </header>
      <App />
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap gap-x-4 px-4 py-3 text-caption text-muted-foreground">
          <span>
            Los PDF se procesan en tu navegador y no se envían a ningún
            servidor.
          </span>
          <Link href="/creditos" className="text-primary-text underline">
            Créditos y licencias
          </Link>
        </div>
      </footer>
    </>
  );
}
