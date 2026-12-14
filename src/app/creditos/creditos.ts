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
    nombre: "forge-ui",
    paquete: "@eder3232/forge-ui",
    uso: "Componentes de la interfaz",
    licencia: "MIT",
    enlace: "https://github.com/eder3232/forge-ui",
  },
  {
    nombre: "Base UI",
    paquete: "@base-ui/react",
    uso: "Comportamiento de los controles (selectores, deslizadores, diálogos), vía forge-ui",
    licencia: "MIT",
    enlace: "https://github.com/mui/base-ui",
  },
  {
    nombre: "tailwind-variants",
    paquete: "tailwind-variants",
    uso: "Variantes de estilo de los componentes, vía forge-ui",
    licencia: "MIT",
    enlace: "https://github.com/heroui-inc/tailwind-variants",
  },
  {
    nombre: "tailwind-merge",
    paquete: "tailwind-merge",
    uso: "Combina las clases de estilo, vía forge-ui",
    licencia: "MIT",
    enlace: "https://github.com/dcastil/tailwind-merge",
  },
  {
    nombre: "clsx",
    paquete: "clsx",
    uso: "Arma las clases de estilo, vía forge-ui",
    licencia: "MIT",
    enlace: "https://github.com/lukeed/clsx",
  },
  {
    nombre: "Lucide",
    paquete: "lucide-react",
    uso: "Íconos",
    licencia: "ISC",
    enlace: "https://github.com/lucide-icons/lucide",
  },
  {
    nombre: "Tailwind CSS",
    paquete: "tailwindcss",
    uso: "Hoja de estilos",
    licencia: "MIT",
    enlace: "https://github.com/tailwindlabs/tailwindcss",
  },
  {
    nombre: "Roboto",
    uso: "Tipografía de la interfaz",
    licencia: "Apache-2.0",
    enlace: "https://github.com/googlefonts/roboto-3-classic",
  },
  {
    nombre: "Shippori Mincho B1",
    uso: "Tipografía de la ficha de créditos",
    licencia: "SIL Open Font License 1.1",
    enlace: "https://github.com/fontdasu/ShipporiMincho",
  },
  {
    nombre: "Geist Mono",
    uso: "Tipografía de los nombres de archivo",
    licencia: "SIL Open Font License 1.1",
    enlace: "https://github.com/vercel/geist-font",
  },
];
