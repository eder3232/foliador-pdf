// Bibliotecas de terceros que llegan al navegador, con su licencia (spec 0004).
// Si se agrega una dependencia de producción, `creditos.test.ts` exige agregarla aquí.

export interface Credito {
  nombre: string;
  /** Paquete de npm; ausente en recursos que no son paquetes (la tipografía). */
  paquete?: string;
  uso: string;
  licencia: string;
  enlace: string;
}

export const CREDITOS: Credito[] = [
  {
    nombre: "PDF.js",
    paquete: "pdfjs-dist",
    uso: "Dibuja la vista previa de las páginas",
    licencia: "Apache-2.0",
    enlace: "https://github.com/mozilla/pdf.js",
  },
  {
    nombre: "pdf-lib (versión de Cantoo)",
    paquete: "@cantoo/pdf-lib",
    uso: "Abre el PDF y le agrega los folios",
    licencia: "MIT",
    enlace: "https://github.com/cantoo-scribe/pdf-lib",
  },
  {
    nombre: "node-qrcode",
    paquete: "qrcode",
    uso: 'Dibuja el código QR para abrir "Mi letra" en el celular',
    licencia: "MIT",
    enlace: "https://github.com/soldair/node-qrcode",
  },
  {
    nombre: "XState",
    paquete: "xstate",
    uso: "Estados de la aplicación",
    licencia: "MIT",
    enlace: "https://github.com/statelyai/xstate",
  },
  {
    nombre: "@xstate/react",
    paquete: "@xstate/react",
    uso: "XState en React",
    licencia: "MIT",
    enlace: "https://github.com/statelyai/xstate",
  },
  {
    nombre: "Zod",
    paquete: "zod",
    uso: "Validación de la configuración",
    licencia: "MIT",
    enlace: "https://github.com/colinhacks/zod",
  },
  {
    nombre: "React",
    paquete: "react",
    uso: "Interfaz",
    licencia: "MIT",
    enlace: "https://github.com/facebook/react",
  },
  {
    nombre: "React DOM",
    paquete: "react-dom",
    uso: "Interfaz",
    licencia: "MIT",
    enlace: "https://github.com/facebook/react",
  },
  {
    nombre: "Next.js",
    paquete: "next",
    uso: "Marco de la aplicación",
    licencia: "MIT",
    enlace: "https://github.com/vercel/next.js",
  },
  {
    nombre: "Radix UI",
    paquete: "radix-ui",
    uso: "Controles accesibles (selectores, deslizadores)",
    licencia: "MIT",
    enlace: "https://github.com/radix-ui/primitives",
  },
  {
    nombre: "shadcn/ui (cn)",
    paquete: "cn",
    uso: "Estilos de los componentes",
    licencia: "MIT",
    enlace: "https://github.com/shadcn-ui/ui",
  },
  {
    nombre: "class-variance-authority",
    paquete: "class-variance-authority",
    uso: "Variantes de estilo de los componentes",
    licencia: "Apache-2.0",
    enlace: "https://github.com/joe-bell/cva",
  },
  {
    nombre: "Lucide",
    paquete: "lucide-react",
    uso: "Íconos",
    licencia: "ISC",
    enlace: "https://github.com/lucide-icons/lucide",
  },
  {
    nombre: "tw-animate-css",
    paquete: "tw-animate-css",
    uso: "Animaciones de los componentes",
    licencia: "MIT",
    enlace: "https://github.com/Wombosvideo/tw-animate-css",
  },
  {
    nombre: "Tailwind CSS",
    paquete: "tailwindcss",
    uso: "Hoja de estilos",
    licencia: "MIT",
    enlace: "https://github.com/tailwindlabs/tailwindcss",
  },
  {
    nombre: "Geist",
    uso: "Tipografía de la interfaz",
    licencia: "SIL Open Font License 1.1",
    enlace: "https://github.com/vercel/geist-font",
  },
];
