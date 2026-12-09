"use client";
import dynamic from "next/dynamic";
// pdf.js usa APIs del navegador: se carga sin SSR.
const Visor = dynamic(() => import("./visor"), { ssr: false });
export default function Cargador() {
  return <Visor />;
}
