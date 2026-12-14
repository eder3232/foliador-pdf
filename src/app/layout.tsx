import type { Metadata } from "next";
import { Geist_Mono, Roboto } from "next/font/google";
import { ProveedorUi } from "@/components/ProveedorUi";
import "./globals.css";

// La variable que lee el tema de forge-ui.
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Foliador PDF",
  description:
    "Pon el número de folio en cada página de un PDF, directamente en tu navegador.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${roboto.variable} ${geistMono.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        <ProveedorUi>{children}</ProveedorUi>
      </body>
    </html>
  );
}
