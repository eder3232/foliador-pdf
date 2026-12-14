import type { Metadata } from "next";
import Link from "next/link";
import { Shippori_Mincho_B1 } from "next/font/google";
import paquete from "../../../package.json";
import { CREDITOS } from "./creditos";
import { FichaHitagi } from "./FichaHitagi";

export const metadata: Metadata = {
  title: "Créditos y licencias — Foliador PDF",
};

// La tipografía de la marca se carga solo aquí (la variable que lee forge-ui).
const mincho = Shippori_Mincho_B1({
  variable: "--font-hitagi",
  weight: ["500", "700", "800"],
  subsets: ["latin"],
  display: "swap",
});

export default function Creditos() {
  return (
    <main
      className={`${mincho.variable} mx-auto grid w-full max-w-3xl gap-6 p-6`}
    >
      <div className="grid gap-2">
        <Link
          href="/"
          className="text-body text-muted-foreground hover:underline"
        >
          ← Volver al foliador
        </Link>
        <h1 className="text-headline">Créditos y licencias</h1>
      </div>
      <FichaHitagi version={paquete.version} />
      <p className="text-body text-muted-foreground">
        Foliador PDF funciona por completo en tu navegador: los PDF nunca se
        suben a un servidor. Está hecho con estas bibliotecas de código abierto,
        a cuyos autores agradecemos.
      </p>
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-border text-left">
            <th className="py-2 pr-4 text-subtitle">Biblioteca</th>
            <th className="py-2 pr-4 text-subtitle">Para qué</th>
            <th className="py-2 text-subtitle">Licencia</th>
          </tr>
        </thead>
        <tbody>
          {CREDITOS.map((c) => (
            <tr key={c.nombre} className="border-b border-border align-top">
              <td className="py-2 pr-4">
                <a
                  href={c.enlace}
                  className="text-primary-text underline"
                  rel="noreferrer"
                >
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
