"use client";
// Página "Mi letra" (spec 0005): captura las 5 muestras de cada dígito, las guarda solo en
// este navegador y permite enviarlas a la PC.
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Grid3x3,
  PenLine,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { Alert, Button, ConfirmDialog } from "@eder3232/forge-ui/core";
import {
  DIGITOS,
  estadisticas,
  MUESTRAS_MINIMAS,
  MUESTRAS_POR_DIGITO,
  perfilVacio,
  type Muestra,
  type PerfilLetra,
} from "@/lib/folio/styles/manuscrito";
import { letraDelNavegador } from "@/lib/letraPropia";
import { enviarPerfil, ImportarLetra } from "./archivoLetra";
import { Lienzo, type EstadoPuntero } from "./Lienzo";
import { VistaPreviaLetra } from "./VistaPreviaLetra";

/** Tras este tiempo sin escribir, el modo guiado pasa a la muestra siguiente. */
const AVANCE_MS = 1200;
const TOTAL = DIGITOS.length * MUESTRAS_POR_DIGITO;

interface Posicion {
  d: number;
  i: number;
}

export default function CapturaLetra() {
  const [perfil, setPerfil] = useState<PerfilLetra>(
    () => letraDelNavegador().leer() ?? perfilVacio(),
  );
  const [modo, setModo] = useState<"guiado" | "rejilla">(() =>
    window.matchMedia("(pointer: coarse)").matches ? "guiado" : "rejilla",
  );
  const [pos, setPos] = useState<Posicion>({ d: 0, i: 0 });
  const [conMouse, setConMouse] = useState(false);
  const [noGuarda, setNoGuarda] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const puntero = useRef<EstadoPuntero>({ lapizVisto: false });
  const avance = useRef<ReturnType<typeof setTimeout>>(undefined);

  const est = estadisticas(perfil);
  const digito = DIGITOS[pos.d];
  const muestraActual = perfil.muestras[digito][pos.i];

  const guardar = (nuevo: PerfilLetra) => {
    setPerfil(nuevo);
    setNoGuarda(!letraDelNavegador().guardar(nuevo));
  };

  const fijarMuestra = (p: Posicion, m: Muestra | null) => {
    const d = DIGITOS[p.d];
    const lista = [...perfil.muestras[d]];
    lista[p.i] = m;
    guardar({
      ...perfil,
      actualizado: new Date().toISOString(),
      muestras: { ...perfil.muestras, [d]: lista },
    });
  };

  const mover = (paso: 1 | -1) => {
    clearTimeout(avance.current);
    setPos((p) => {
      const k = Math.min(
        TOTAL - 1,
        Math.max(0, p.d * MUESTRAS_POR_DIGITO + p.i + paso),
      );
      return {
        d: Math.floor(k / MUESTRAS_POR_DIGITO),
        i: k % MUESTRAS_POR_DIGITO,
      };
    });
  };

  const alCambiar = (p: Posicion, m: Muestra | null) => {
    if (puntero.current.ultimo === "mouse") setConMouse(true);
    fijarMuestra(p, m);
    if (modo === "guiado" && m) {
      clearTimeout(avance.current);
      avance.current = setTimeout(() => mover(1), AVANCE_MS);
    }
  };
  const alEmpezar = (p: Posicion) => {
    clearTimeout(avance.current);
    if (p.d !== pos.d || p.i !== pos.i) setPos(p);
  };

  const deshacer = () => {
    clearTimeout(avance.current);
    if (!muestraActual) return;
    const trazos = muestraActual.trazos.slice(0, -1);
    fijarMuestra(pos, trazos.length ? { ...muestraActual, trazos } : null);
  };
  const borrarMuestra = () => {
    clearTimeout(avance.current);
    fijarMuestra(pos, null);
  };

  const herramientas = (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outlined"
        color="neutral"
        startIcon={<Undo2 />}
        onClick={deshacer}
        disabled={!muestraActual}
      >
        Deshacer trazo
      </Button>
      <Button
        variant="outlined"
        color="neutral"
        startIcon={<Eraser />}
        onClick={borrarMuestra}
        disabled={!muestraActual}
      >
        Borrar muestra
      </Button>
    </div>
  );

  return (
    <main className="mx-auto grid w-full max-w-4xl gap-5 p-4 sm:p-6">
      <div className="grid gap-2">
        <Link
          href="/"
          className="text-body text-muted-foreground hover:underline"
        >
          ← Volver al foliador
        </Link>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-headline">Mi letra</h1>
          <Button
            variant="text"
            startIcon={modo === "guiado" ? <Grid3x3 /> : <PenLine />}
            onClick={() => setModo(modo === "guiado" ? "rejilla" : "guiado")}
          >
            {modo === "guiado" ? "Ver todas las muestras" : "Modo guiado"}
          </Button>
        </div>
        <p className="text-body text-muted-foreground">
          Escribe cada número como lo harías al foliar a mano, entre la línea de
          abajo y la punteada. Tu letra queda solo en este dispositivo. Úsala
          para tus propios folios.
        </p>
        {conMouse && (
          <Alert severity="warning" role="status">
            Con el mouse la letra sale torpe. Para un resultado real, abre esta
            página en tu celular o usa un lápiz.
          </Alert>
        )}
        {noGuarda && (
          <Alert severity="error">
            Este navegador no permite guardar la letra (¿modo privado o
            almacenamiento lleno?). Envíala a tu PC antes de cerrar la página.
          </Alert>
        )}
      </div>

      {modo === "guiado" ? (
        <section className="grid gap-3" aria-label="Captura guiada">
          <p className="text-body-lg" aria-live="polite">
            Escribe el <strong className="text-headline">{digito}</strong>{" "}
            <span className="text-muted-foreground">
              (muestra {pos.i + 1} de {MUESTRAS_POR_DIGITO})
            </span>
          </p>
          <Lienzo
            muestra={muestraActual}
            alCambiar={(m) => alCambiar(pos, m)}
            alEmpezar={() => alEmpezar(pos)}
            puntero={puntero}
            className="h-64 w-full sm:h-72"
            aria-label={`Lienzo para escribir el ${digito}`}
          />
          <div className="flex flex-wrap justify-between gap-2">
            {herramientas}
            <div className="flex gap-2">
              <Button
                variant="outlined"
                color="neutral"
                startIcon={<ChevronLeft />}
                onClick={() => mover(-1)}
              >
                Anterior
              </Button>
              <Button
                variant="outlined"
                color="neutral"
                endIcon={<ChevronRight />}
                onClick={() => mover(1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <section className="grid gap-3" aria-label="Todas las muestras">
          {herramientas}
          <div className="grid gap-2">
            {DIGITOS.map((d, di) => (
              <div key={d} className="grid grid-cols-5 gap-2">
                {perfil.muestras[d].map((m, i) => {
                  const p = { d: di, i };
                  const elegida = pos.d === di && pos.i === i;
                  return (
                    <Lienzo
                      key={i}
                      muestra={m}
                      etiqueta={d}
                      alCambiar={(m) => alCambiar(p, m)}
                      alEmpezar={() => alEmpezar(p)}
                      puntero={puntero}
                      className={
                        "h-20 w-full sm:h-24" +
                        (elegida ? " ring-2 ring-primary" : "")
                      }
                      aria-label={`Muestra ${i + 1} del ${d}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid gap-2" aria-label="Vista previa">
        <h2 className="text-subtitle">Así se verán tus folios</h2>
        <VistaPreviaLetra perfil={perfil} />
        <p className="text-body" role="status" data-testid="estado-letra">
          {est.llenas} de {TOTAL} muestras.{" "}
          {est.faltantes.length === 0
            ? "Tu letra ya se puede usar en el foliador."
            : `Para usarla faltan muestras de: ${est.faltantes.join(", ")} (mínimo ${MUESTRAS_MINIMAS} de cada número).`}
        </p>
      </section>

      <section
        className="grid gap-3 sm:grid-cols-2"
        aria-label="Tu archivo de letra"
      >
        <div className="grid content-start gap-2">
          <Button
            variant="contained"
            startIcon={<Send />}
            onClick={() => void enviarPerfil(perfil)}
            disabled={est.llenas === 0}
          >
            Enviar a mi PC
          </Button>
          <p className="text-caption text-muted-foreground">
            En el celular se abre el menú de compartir (WhatsApp, correo,
            Drive…); si no se puede, se descarga el archivo. En la PC, impórtalo
            en el panel del manuscrito.
          </p>
        </div>
        <ImportarLetra alImportar={setPerfil} />
        <div className="grid content-start gap-2 sm:col-span-2">
          <Button
            variant="text"
            color="error"
            startIcon={<Trash2 />}
            className="justify-self-start"
            onClick={() => setConfirmarBorrar(true)}
            disabled={est.llenas === 0}
          >
            Borrar mi letra
          </Button>
          <ConfirmDialog
            open={confirmarBorrar}
            onOpenChange={setConfirmarBorrar}
            title="¿Borrar tu letra de este navegador?"
            description="No se puede deshacer."
            confirmLabel="Borrar"
            destructive
            onConfirm={() => {
              letraDelNavegador().borrar();
              setPerfil(perfilVacio());
              setPos({ d: 0, i: 0 });
            }}
          />
        </div>
      </section>
    </main>
  );
}
