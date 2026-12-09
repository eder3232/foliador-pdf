import type { Metadata } from "next";
import { PaginaLetra } from "@/components/letra/PaginaLetra";

export const metadata: Metadata = {
  title: "Mi letra — Foliador PDF",
};

export default function Letra() {
  return <PaginaLetra />;
}
