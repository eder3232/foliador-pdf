"use client";
// Panel de configuración (spec 0006): secciones plegables de un Inspector, una fila por opción,
// con «Restablecer» por fila y por sección.
import { useState } from "react";
import { Shuffle, UserRound } from "lucide-react";
import { Alert, Button, TextField } from "@eder3232/forge-ui/core";
import { PropertyRow } from "@eder3232/forge-ui/app";
import {
  cambioConfigSchema,
  cambioDeEstilo,
  cambioRestablecer,
  esModificada,
  folioConfigSchema,
  valoresDeFabrica,
  FOLIO_MAXIMO,
  type CambioConfig,
  type Estilo,
  type FolioConfig,
} from "@/lib/folio/config";
import { nuevaSemilla } from "@/lib/folio/random";
import { estadoArchivo } from "@/machine/foliador";
import {
  conUnidad,
  FilaDeslizador,
  FilaEntero,
  FilaPosicion,
  FilaSelector,
  Nota,
  Seccion,
  type Restablecible,
} from "./filas";
import { SeccionLetra } from "./SeccionLetra";
import { Foliador, useEnviar } from "./contexto";

type Clave = keyof FolioConfig;

const ESTILOS = [
  { value: "digital", label: "Digital" },
  { value: "mecanico", label: "Numerador mecánico" },
  { value: "manuscrito", label: "Manuscrito (lapicero)" },
] as const;

const ESQUINAS = [
  { value: "superiorDerecha", label: "Superior derecha" },
  { value: "superiorIzquierda", label: "Superior izquierda" },
  { value: "inferiorDerecha", label: "Inferior derecha" },
  { value: "inferiorIzquierda", label: "Inferior izquierda" },
] as const;

const TINTAS = [
  { value: "violeta", label: "Violeta" },
  { value: "azul", label: "Azul" },
  { value: "negro", label: "Negro" },
] as const;

const TINTAS_LAPICERO = [
  { value: "azul", label: "Azul" },
  { value: "negro", label: "Negro" },
  { value: "rojo", label: "Rojo" },
] as const;

const FUENTES = [
  { value: "helveticaNegrita", label: "Helvetica negrita" },
  { value: "helvetica", label: "Helvetica" },
  { value: "courierNegrita", label: "Courier negrita (máquina de escribir)" },
] as const;

const CONTENIDOS = [
  { value: "numero", label: "Número (17)" },
  { value: "letras", label: "Letras (DIECISIETE)" },
  { value: "ambos", label: "Número y letras" },
] as const;

const SENTIDOS = [
  { value: "ascendente", label: "Ascendente" },
  { value: "descendente", label: "Descendente (desde la última hoja)" },
] as const;

/** Los límites del esquema, para el número exacto de la posición. */
const limites = (clave: "margenHorizontalCm" | "rotacionGrados") => {
  const s = folioConfigSchema.shape[clave];
  return { min: s.minValue ?? 0, max: s.maxValue ?? 0 };
};
const LIMITE_MARGEN = limites("margenHorizontalCm");
const LIMITE_GIRO = limites("rotacionGrados");

function nombreDesgaste(n: number): string {
  if (n < 15) return "Como nuevo";
  if (n < 40) return "Poco uso";
  if (n < 65) return "Uso normal";
  if (n < 90) return "Gastado";
  return "Muy gastado";
}

function nombreCuidado(n: number): string {
  if (n < 15) return "Muy prolija";
  if (n < 40) return "Prolija";
  if (n < 65) return "Normal";
  if (n < 90) return "Rápida";
  return "Apurada";
}

const OPCIONES: Partial<
  Record<keyof FolioConfig, readonly { value: string; label: string }[]>
> = {
  estilo: ESTILOS,
  esquina: ESQUINAS,
  tinta: TINTAS,
  tintaLapicero: TINTAS_LAPICERO,
  fuente: FUENTES,
  contenido: CONTENIDOS,
  sentido: SENTIDOS,
};

/** El valor de fábrica como se ve en el control, para el tooltip de «Restablecer». */
function textoDeFabrica(clave: Clave, f: FolioConfig): string {
  const v = f[clave];
  const opcion = OPCIONES[clave]?.find((o) => o.value === v);
  if (opcion) return opcion.label;
  const n = v as number;
  switch (clave) {
    case "margenHorizontalCm":
    case "margenVerticalCm":
      return conUnidad(n, 0.1, "cm");
    case "variacionXCm":
    case "variacionYCm":
      return conUnidad(n, 0.05, "cm");
    case "rotacionGrados":
      return conUnidad(n, 1, "°");
    case "variacionGrados":
      return conUnidad(n, 0.5, "°");
    case "desgaste":
      return nombreDesgaste(n);
    case "cuidado":
      return nombreCuidado(n);
    case "alturaDigitoMm":
      return conUnidad(n, 0.1, "mm");
    case "alturaManuscritoMm":
      return conUnidad(n, 0.5, "mm");
    case "tamanoPt":
      return conUnidad(n, 1, "pt");
    case "opacidad":
      return conUnidad(n, 1, "%");
    case "prefijo":
      return "sin prefijo";
    case "letra":
      return "Procedural";
    default:
      return String(v);
  }
}

/** Prefijo que puede quedar a medio escribir (o inválido) sin romper la configuración. */
function FilaPrefijo({
  valor,
  deshabilitado,
  alCambiar,
  ...restablecer
}: {
  valor: string;
  deshabilitado: boolean;
  alCambiar: (prefijo: string) => void;
} & Restablecible) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const valido = (texto: string) =>
    cambioConfigSchema.safeParse({ prefijo: texto }).success;
  const invalido = borrador !== null && !valido(borrador);
  return (
    <PropertyRow label="Prefijo (opcional)" {...restablecer}>
      {(control) => (
        <TextField
          {...control}
          value={borrador ?? valor}
          disabled={deshabilitado}
          error={invalido}
          helperText={invalido ? "Valor no válido" : undefined}
          onValueChange={(texto) => {
            setBorrador(texto);
            if (valido(texto)) alCambiar(texto);
          }}
          onBlur={() => setBorrador(null)}
        />
      )}
    </PropertyRow>
  );
}

export function PanelConfig() {
  const enviar = useEnviar();
  const c = Foliador.useSelector((s) => s.context.config);
  const d = Foliador.useSelector((s) => estadoArchivo(s) === "procesando");
  const noEscaneado = Foliador.useSelector(
    (s) => s.context.archivo?.escaneado === false,
  );
  const cambiar = (cambio: CambioConfig) =>
    enviar({ type: "CONFIG.CAMBIAR", cambio });
  const restablecer = (claves: readonly string[]) =>
    cambiar(cambioRestablecer(c, claves as Clave[], nuevaSemilla()));
  const fabrica = valoresDeFabrica(c.estilo);

  /** Props de una fila ligada a una opción: modificado, restablecer y valor de fábrica. */
  const fila = (clave: Clave): Restablecible => ({
    name: clave,
    modified: esModificada(c, clave),
    onReset: () => restablecer([clave]),
    factoryValue: textoDeFabrica(clave, fabrica),
  });

  const hayVariacion =
    c.variacionXCm > 0 || c.variacionYCm > 0 || c.variacionGrados > 0;
  const mecanico = c.estilo === "mecanico";
  const manuscrito = c.estilo === "manuscrito";
  const simulado = mecanico || manuscrito;

  return (
    <>
      <Seccion title="Estilo" onReset={restablecer}>
        <FilaSelector<Estilo>
          etiqueta="Tipo de folio"
          valor={c.estilo}
          opciones={ESTILOS}
          deshabilitado={d}
          alCambiar={(estilo) =>
            cambiar(cambioDeEstilo(c, estilo, nuevaSemilla()))
          }
          {...fila("estilo")}
        />
        {simulado && (
          <Nota>
            Es una simulación: no reemplaza el foliado físico cuando la entidad
            lo exige.
          </Nota>
        )}
        {simulado && noEscaneado && (
          <Alert severity="warning" role="status" data-testid="aviso-digital">
            Este PDF no parece escaneado: un folio de sello o a mano puede verse
            pegado encima del documento. Si se va a imprimir, no hay problema.
          </Alert>
        )}
      </Seccion>

      <Seccion title="Posición" onReset={restablecer}>
        <FilaSelector
          etiqueta="Esquina"
          valor={c.esquina}
          opciones={ESQUINAS}
          deshabilitado={d}
          alCambiar={(esquina) => cambiar({ esquina })}
          {...fila("esquina")}
        />
        <FilaPosicion
          etiqueta="Distancia al borde lateral"
          valor={c.margenHorizontalCm}
          min={0}
          max={10}
          paso={0.1}
          limite={LIMITE_MARGEN}
          unidad="cm"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ margenHorizontalCm: n })}
          {...fila("margenHorizontalCm")}
        />
        <FilaPosicion
          etiqueta={
            c.esquina.startsWith("superior")
              ? "Distancia al borde superior"
              : "Distancia al borde inferior"
          }
          valor={c.margenVerticalCm}
          min={0}
          max={10}
          paso={0.1}
          limite={LIMITE_MARGEN}
          unidad="cm"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ margenVerticalCm: n })}
          {...fila("margenVerticalCm")}
        />
        <FilaPosicion
          etiqueta="Giro"
          valor={c.rotacionGrados}
          min={-90}
          max={90}
          paso={1}
          limite={LIMITE_GIRO}
          unidad="°"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ rotacionGrados: n })}
          {...fila("rotacionGrados")}
        />
      </Seccion>

      <Seccion title="Variación entre hojas" onReset={restablecer}>
        <Nota>
          {simulado
            ? "La posición y el giro cambian poco a poco de una hoja a otra, como lo haría una persona, sin pasar de ± el máximo."
            : "Cada hoja toma un valor al azar dentro de ± el máximo, para que no se vean idénticas."}
        </Nota>
        <FilaDeslizador
          etiqueta="Desplazamiento horizontal máx."
          valor={c.variacionXCm}
          min={0}
          max={2}
          paso={0.05}
          unidad="cm"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ variacionXCm: n })}
          {...fila("variacionXCm")}
        />
        <FilaDeslizador
          etiqueta="Desplazamiento vertical máx."
          valor={c.variacionYCm}
          min={0}
          max={2}
          paso={0.05}
          unidad="cm"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ variacionYCm: n })}
          {...fila("variacionYCm")}
        />
        <FilaDeslizador
          etiqueta="Giro máx."
          valor={c.variacionGrados}
          min={0}
          max={15}
          paso={0.5}
          unidad="°"
          deshabilitado={d}
          alCambiar={(n) => cambiar({ variacionGrados: n })}
          {...fila("variacionGrados")}
        />
        <div>
          <Button
            variant="outlined"
            color="neutral"
            startIcon={<Shuffle />}
            disabled={d || !hayVariacion}
            onClick={() => enviar({ type: "REGENERAR" })}
          >
            Otra variación
          </Button>
        </div>
      </Seccion>

      <Seccion title="Apariencia" onReset={restablecer}>
        {mecanico ? (
          <>
            <FilaSelector
              etiqueta="Tinta"
              valor={c.tinta}
              opciones={TINTAS}
              deshabilitado={d}
              alCambiar={(tinta) => cambiar({ tinta })}
              {...fila("tinta")}
            />
            <FilaDeslizador
              etiqueta="Desgaste del numerador"
              valor={c.desgaste}
              min={0}
              max={100}
              paso={5}
              texto={nombreDesgaste}
              ayuda="A la izquierda, sellos nítidos y parejos; a la derecha, ruedas desalineadas, tinta irregular y muescas."
              deshabilitado={d}
              alCambiar={(n) => cambiar({ desgaste: n })}
              {...fila("desgaste")}
            />
            <FilaDeslizador
              etiqueta="Altura de los dígitos"
              valor={c.alturaDigitoMm}
              min={3}
              max={6}
              paso={0.1}
              unidad="mm"
              deshabilitado={d}
              alCambiar={(n) => cambiar({ alturaDigitoMm: n })}
              {...fila("alturaDigitoMm")}
            />
          </>
        ) : manuscrito ? (
          <>
            <SeccionLetra deshabilitado={d} fila={fila("letra")} />
            <FilaSelector
              etiqueta="Tinta"
              valor={c.tintaLapicero}
              opciones={TINTAS_LAPICERO}
              deshabilitado={d}
              alCambiar={(tintaLapicero) => cambiar({ tintaLapicero })}
              {...fila("tintaLapicero")}
            />
            <FilaDeslizador
              etiqueta="Cuidado de la letra"
              valor={c.cuidado}
              min={0}
              max={100}
              paso={5}
              texto={nombreCuidado}
              ayuda="A la izquierda, números parejos y claros; a la derecha, letra apurada: más inclinada, desigual y con saltos de tinta."
              deshabilitado={d}
              alCambiar={(n) => cambiar({ cuidado: n })}
              {...fila("cuidado")}
            />
            <FilaDeslizador
              etiqueta="Altura de los números"
              valor={c.alturaManuscritoMm}
              min={4}
              max={9}
              paso={0.5}
              unidad="mm"
              deshabilitado={d}
              alCambiar={(n) => cambiar({ alturaManuscritoMm: n })}
              {...fila("alturaManuscritoMm")}
            />
            {c.letra === "procedural" && (
              <div>
                <Button
                  variant="outlined"
                  color="neutral"
                  startIcon={<UserRound />}
                  disabled={d}
                  onClick={() => cambiar({ persona: nuevaSemilla() })}
                >
                  Otra persona
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <FilaSelector
              etiqueta="Fuente"
              valor={c.fuente}
              opciones={FUENTES}
              deshabilitado={d}
              alCambiar={(fuente) => cambiar({ fuente })}
              {...fila("fuente")}
            />
            <FilaDeslizador
              etiqueta="Tamaño"
              valor={c.tamanoPt}
              min={6}
              max={72}
              paso={1}
              unidad="pt"
              deshabilitado={d}
              alCambiar={(n) => cambiar({ tamanoPt: n })}
              {...fila("tamanoPt")}
            />
            <PropertyRow label="Color" {...fila("color")}>
              {(control) => (
                <div className="flex items-center gap-2">
                  <input
                    id={control.id}
                    type="color"
                    className="h-8 w-14 cursor-pointer rounded border border-border bg-card p-0.5 disabled:cursor-default disabled:opacity-50"
                    value={c.color}
                    disabled={d}
                    onChange={(e) => cambiar({ color: e.target.value })}
                  />
                  <span className="text-caption text-muted-foreground tabular-nums">
                    {c.color}
                  </span>
                </div>
              )}
            </PropertyRow>
            <FilaDeslizador
              etiqueta="Opacidad"
              valor={c.opacidad}
              min={0}
              max={100}
              paso={1}
              unidad="%"
              deshabilitado={d}
              alCambiar={(n) => cambiar({ opacidad: n })}
              {...fila("opacidad")}
            />
          </>
        )}
      </Seccion>

      <Seccion title="Numeración" onReset={restablecer}>
        {simulado ? (
          <Nota>
            {mecanico
              ? "Seis ruedas, solo números con ceros a la izquierda: 000001 a 999 999."
              : "Solo números, sin ceros a la izquierda."}
          </Nota>
        ) : (
          <FilaSelector
            etiqueta="Contenido"
            valor={c.contenido}
            opciones={CONTENIDOS}
            deshabilitado={d}
            alCambiar={(contenido) => cambiar({ contenido })}
            {...fila("contenido")}
          />
        )}
        <FilaSelector
          etiqueta="Sentido"
          valor={c.sentido}
          opciones={SENTIDOS}
          deshabilitado={d}
          alCambiar={(sentido) => cambiar({ sentido })}
          {...fila("sentido")}
        />
        <FilaEntero
          etiqueta="Número inicial"
          valor={c.inicio}
          min={0}
          max={FOLIO_MAXIMO}
          deshabilitado={d}
          alCambiar={(inicio) => cambiar({ inicio })}
          {...fila("inicio")}
        />
        {!simulado && (
          <FilaEntero
            etiqueta="Dígitos (ceros)"
            valor={c.digitos}
            min={0}
            max={9}
            deshabilitado={d}
            alCambiar={(digitos) => cambiar({ digitos })}
            {...fila("digitos")}
          />
        )}
        {!simulado && (
          <FilaPrefijo
            valor={c.prefijo}
            deshabilitado={d}
            alCambiar={(prefijo) => cambiar({ prefijo })}
            {...fila("prefijo")}
          />
        )}
      </Seccion>
    </>
  );
}
