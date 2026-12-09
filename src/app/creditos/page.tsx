import type { Metadata } from "next";
import Link from "next/link";
import { CREDITOS } from "./creditos";

export const metadata: Metadata = {
  title: "Créditos y licencias — Foliador PDF",
};

export default function Creditos() {
  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 p-6">
      <div className="grid gap-2">
        <Link
          href="/"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Volver al foliador
        </Link>
        <h1 className="text-2xl font-semibold">Créditos y licencias</h1>
        <p className="text-sm text-muted-foreground">
          Foliador PDF funciona por completo en tu navegador: los PDF nunca se
          suben a un servidor. Está hecho con estas bibliotecas de código
          abierto, a cuyos autores agradecemos.
        </p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="py-2 pr-4 font-medium">Biblioteca</th>
            <th className="py-2 pr-4 font-medium">Para qué</th>
            <th className="py-2 font-medium">Licencia</th>
          </tr>
        </thead>
        <tbody>
          {CREDITOS.map((c) => (
            <tr key={c.nombre} className="border-b align-top">
              <td className="py-2 pr-4">
                <a href={c.enlace} className="underline" rel="noreferrer">
                  {c.nombre}
                </a>
              </td>
              <td className="py-2 pr-4 text-muted-foreground">{c.uso}</td>
              <td className="py-2">{c.licencia}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
