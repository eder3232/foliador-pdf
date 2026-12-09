// Web Worker: carga el PDF, estampa la página de vista previa o el documento completo.
// Los PDF del usuario nunca salen del navegador.
import type { PDFDocument } from "@cantoo/pdf-lib";
import type { PedidoWorker, Progreso, RespuestaWorker } from "./protocolo";
import { pareceEscaneado } from "./origen";
import { cargarPdf, estamparDocumento, estamparPaginaSuelta } from "./stamp";

const ambito = globalThis as unknown as {
  postMessage(mensaje: RespuestaWorker, transferir?: Transferable[]): void;
  onmessage: ((e: MessageEvent<PedidoWorker>) => void) | null;
};

/** Documento cargado para la vista previa (nunca se modifica: se estampan copias). */
let documento: PDFDocument | undefined;

function mensajeDeError(e: unknown): string {
  // Límites de la configuración (p. ej. el folio máximo del numerador): ya vienen explicados.
  if (e instanceof RangeError) return e.message;
  const texto = e instanceof Error ? e.message : String(e);
  if (/password|encrypt/i.test(texto)) {
    return "El PDF está protegido con contraseña de apertura y no se puede foliar.";
  }
  if (/parse|invalid|header|xref/i.test(texto)) {
    return "El archivo no es un PDF válido o está dañado.";
  }
  return `No se pudo procesar el PDF: ${texto}`;
}

async function atender(p: PedidoWorker): Promise<void> {
  switch (p.tipo) {
    case "cargar": {
      documento = await cargarPdf(new Uint8Array(p.bytes));
      ambito.postMessage({
        tipo: "cargado",
        id: p.id,
        paginas: documento.getPageCount(),
        escaneado: pareceEscaneado(documento),
      });
      return;
    }
    case "previsualizar": {
      if (!documento) throw new Error("No hay documento cargado");
      const { bytes } = await estamparPaginaSuelta(
        documento,
        p.indice,
        p.config,
        p.semilla,
        p.recursos,
      );
      ambito.postMessage({ tipo: "previa", id: p.id, bytes }, [bytes.buffer]);
      return;
    }
    case "procesar": {
      const avisar = (progreso: Progreso) =>
        ambito.postMessage({ tipo: "progreso", id: p.id, progreso });
      avisar({ fase: "abriendo", hechas: 0, total: 0 });
      // Documento nuevo: el de la vista previa debe quedar sin folios.
      const doc = await cargarPdf(new Uint8Array(p.bytes));
      // Avisos agrupados: cientos de mensajes seguidos traban la página.
      let ultimo = 0;
      const bytes = await estamparDocumento(
        doc,
        p.config,
        p.semilla,
        (hechas, total) => {
          const ahora = performance.now();
          if (hechas === total || ahora - ultimo >= 60) {
            ultimo = ahora;
            avisar({ fase: "foliando", hechas, total });
          }
          if (hechas === total) avisar({ fase: "guardando", hechas, total });
        },
        p.recursos,
      );
      ambito.postMessage({ tipo: "procesado", id: p.id, bytes }, [
        bytes.buffer,
      ]);
      return;
    }
  }
}

ambito.onmessage = (e) => {
  atender(e.data).catch((error: unknown) =>
    ambito.postMessage({
      tipo: "error",
      id: e.data.id,
      mensaje: mensajeDeError(error),
    }),
  );
};
