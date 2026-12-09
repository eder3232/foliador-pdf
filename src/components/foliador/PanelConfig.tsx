"use client";
import { useId, useState, type ReactNode } from "react";
import { Shuffle, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  VARIACION_POR_ESTILO,
  cambioConfigSchema,
  type CambioConfig,
  type Estilo,
  type FolioConfig,
} from "@/lib/folio/config";
import { nuevaSemilla } from "@/lib/folio/random";
import { estadoArchivo } from "@/machine/foliador";
import { Foliador, useEnviar } from "./contexto";

type Opcion = { valor: string; texto: string; deshabilitada?: boolean };

function Campo({
  etiqueta,
  valor,
  children,
}: {
  etiqueta: string;
  valor?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{etiqueta}</Label>
        {valor !== undefined && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {valor}
          </span>
        )}
      </div>
      {children(id)}
    </div>
  );
}

function Deslizador(props: {
  etiqueta: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  unidad: string;
  /** Texto a mostrar en lugar del número. */
  texto?: string;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
}) {
  const decimales = props.paso < 1 ? (props.paso < 0.1 ? 2 : 1) : 0;
  return (
    <Campo
      etiqueta={props.etiqueta}
      valor={props.texto ?? `${props.valor.toFixed(decimales)} ${props.unidad}`}
    >
      {(id) => (
        <Slider
          id={id}
          min={props.min}
          max={props.max}
          step={props.paso}
          value={[props.valor]}
          disabled={props.deshabilitado}
          onValueChange={([n]) => props.alCambiar(n)}
        />
      )}
    </Campo>
  );
}

function Selector(props: {
  etiqueta: string;
  valor: string;
  opciones: Opcion[];
  deshabilitado: boolean;
  alCambiar: (v: string) => void;
}) {
  return (
    <Campo etiqueta={props.etiqueta}>
      {(id) => (
        <Select
          value={props.valor}
          onValueChange={props.alCambiar}
          disabled={props.deshabilitado}
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {props.opciones.map((o) => (
              <SelectItem
                key={o.valor}
                value={o.valor}
                disabled={o.deshabilitada}
              >
                {o.texto}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Campo>
  );
}

/** Texto o número que puede quedar a medio escribir sin romper la configuración. */
function CampoTexto(props: {
  etiqueta: string;
  valor: string;
  tipo?: "text" | "number";
  deshabilitado: boolean;
  /** Devuelve el cambio a enviar, o undefined si lo escrito todavía no es válido. */
  interpretar: (texto: string) => CambioConfig | undefined;
  alCambiar: (cambio: CambioConfig) => void;
}) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const texto = borrador ?? props.valor;
  const cambio = borrador === null ? undefined : props.interpretar(borrador);
  const invalido = borrador !== null && cambio === undefined;
  return (
    <Campo etiqueta={props.etiqueta}>
      {(id) => (
        <>
          <Input
            id={id}
            type={props.tipo ?? "text"}
            value={texto}
            disabled={props.deshabilitado}
            aria-invalid={invalido}
            onChange={(e) => {
              setBorrador(e.target.value);
              const c = props.interpretar(e.target.value);
              if (c) props.alCambiar(c);
            }}
            onBlur={() => setBorrador(null)}
          />
          {invalido && (
            <span className="text-xs text-destructive">Valor no válido</span>
          )}
        </>
      )}
    </Campo>
  );
}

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

/** Acepta el cambio solo si pasa la validación (la máquina vuelve a validarlo). */
const siValido = (cambio: CambioConfig) =>
  cambioConfigSchema.safeParse(cambio).success ? cambio : undefined;

const entero = (clave: "inicio" | "digitos") => (texto: string) =>
  texto.trim() === "" ? undefined : siValido({ [clave]: Number(texto) });

export function PanelConfig() {
  const enviar = useEnviar();
  const c = Foliador.useSelector((s) => s.context.config);
  const procesando = Foliador.useSelector(
    (s) => estadoArchivo(s) === "procesando",
  );
  const cambiar = (cambio: Partial<FolioConfig>) =>
    enviar({ type: "CONFIG.CAMBIAR", cambio });
  const hayVariacion =
    c.variacionXCm > 0 || c.variacionYCm > 0 || c.variacionGrados > 0;
  const d = procesando;
  const mecanico = c.estilo === "mecanico";
  const manuscrito = c.estilo === "manuscrito";
  const simulado = mecanico || manuscrito;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Estilo</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Selector
            etiqueta="Tipo de folio"
            valor={c.estilo}
            deshabilitado={d}
            alCambiar={(v) => {
              const estilo = v as Estilo;
              // Cada estilo arranca con su variación típica (editable después).
              cambiar({
                estilo,
                ...VARIACION_POR_ESTILO[estilo],
                // Al elegir el manuscrito, otra persona escribe.
                ...(estilo === "manuscrito" && c.estilo !== "manuscrito"
                  ? { persona: nuevaSemilla() }
                  : {}),
              });
            }}
            opciones={[
              { valor: "digital", texto: "Digital" },
              { valor: "mecanico", texto: "Numerador mecánico" },
              { valor: "manuscrito", texto: "Manuscrito (lapicero)" },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Posición</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Selector
            etiqueta="Esquina"
            valor={c.esquina}
            deshabilitado={d}
            alCambiar={(v) => cambiar({ esquina: v as FolioConfig["esquina"] })}
            opciones={[
              { valor: "superiorDerecha", texto: "Superior derecha" },
              { valor: "superiorIzquierda", texto: "Superior izquierda" },
              { valor: "inferiorDerecha", texto: "Inferior derecha" },
              { valor: "inferiorIzquierda", texto: "Inferior izquierda" },
            ]}
          />
          <Deslizador
            etiqueta="Distancia al borde lateral"
            valor={c.margenHorizontalCm}
            min={0}
            max={10}
            paso={0.1}
            unidad="cm"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ margenHorizontalCm: n })}
          />
          <Deslizador
            etiqueta={
              c.esquina.startsWith("superior")
                ? "Distancia al borde superior"
                : "Distancia al borde inferior"
            }
            valor={c.margenVerticalCm}
            min={0}
            max={10}
            paso={0.1}
            unidad="cm"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ margenVerticalCm: n })}
          />
          <Deslizador
            etiqueta="Giro"
            valor={c.rotacionGrados}
            min={-90}
            max={90}
            paso={1}
            unidad="°"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ rotacionGrados: n })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Variación entre hojas</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-xs text-muted-foreground">
            {simulado
              ? "La posición y el giro cambian poco a poco de una hoja a otra, como lo haría una persona, sin pasar de ± el máximo."
              : "Cada hoja toma un valor al azar dentro de ± el máximo, para que no se vean idénticas."}
          </p>
          <Deslizador
            etiqueta="Desplazamiento horizontal máx."
            valor={c.variacionXCm}
            min={0}
            max={2}
            paso={0.05}
            unidad="cm"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ variacionXCm: n })}
          />
          <Deslizador
            etiqueta="Desplazamiento vertical máx."
            valor={c.variacionYCm}
            min={0}
            max={2}
            paso={0.05}
            unidad="cm"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ variacionYCm: n })}
          />
          <Deslizador
            etiqueta="Giro máx."
            valor={c.variacionGrados}
            min={0}
            max={15}
            paso={0.5}
            unidad="°"
            deshabilitado={d}
            alCambiar={(n) => cambiar({ variacionGrados: n })}
          />
          <Button
            variant="outline"
            disabled={d || !hayVariacion}
            onClick={() => enviar({ type: "REGENERAR" })}
          >
            <Shuffle aria-hidden /> Otra variación
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Apariencia</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {mecanico ? (
            <>
              <Selector
                etiqueta="Tinta"
                valor={c.tinta}
                deshabilitado={d}
                alCambiar={(v) => cambiar({ tinta: v as FolioConfig["tinta"] })}
                opciones={[
                  { valor: "violeta", texto: "Violeta" },
                  { valor: "azul", texto: "Azul" },
                  { valor: "negro", texto: "Negro" },
                ]}
              />
              <Deslizador
                etiqueta="Desgaste del numerador"
                valor={c.desgaste}
                texto={nombreDesgaste(c.desgaste)}
                min={0}
                max={100}
                paso={5}
                unidad=""
                deshabilitado={d}
                alCambiar={(n) => cambiar({ desgaste: n })}
              />
              <p className="-mt-2 text-xs text-muted-foreground">
                A la izquierda, sellos nítidos y parejos; a la derecha, ruedas
                desalineadas, tinta irregular y muescas.
              </p>
              <Deslizador
                etiqueta="Altura de los dígitos"
                valor={c.alturaDigitoMm}
                min={3}
                max={6}
                paso={0.1}
                unidad="mm"
                deshabilitado={d}
                alCambiar={(n) => cambiar({ alturaDigitoMm: n })}
              />
            </>
          ) : manuscrito ? (
            <>
              <Selector
                etiqueta="Tinta"
                valor={c.tintaLapicero}
                deshabilitado={d}
                alCambiar={(v) =>
                  cambiar({ tintaLapicero: v as FolioConfig["tintaLapicero"] })
                }
                opciones={[
                  { valor: "azul", texto: "Azul" },
                  { valor: "negro", texto: "Negro" },
                  { valor: "rojo", texto: "Rojo" },
                ]}
              />
              <Deslizador
                etiqueta="Cuidado de la letra"
                valor={c.cuidado}
                texto={nombreCuidado(c.cuidado)}
                min={0}
                max={100}
                paso={5}
                unidad=""
                deshabilitado={d}
                alCambiar={(n) => cambiar({ cuidado: n })}
              />
              <p className="-mt-2 text-xs text-muted-foreground">
                A la izquierda, números parejos y claros; a la derecha, letra
                apurada: más inclinada, desigual y con saltos de tinta.
              </p>
              <Deslizador
                etiqueta="Altura de los números"
                valor={c.alturaManuscritoMm}
                min={4}
                max={9}
                paso={0.5}
                unidad="mm"
                deshabilitado={d}
                alCambiar={(n) => cambiar({ alturaManuscritoMm: n })}
              />
              <Button
                variant="outline"
                disabled={d}
                onClick={() => cambiar({ persona: nuevaSemilla() })}
              >
                <UserRound aria-hidden /> Otra persona
              </Button>
            </>
          ) : (
            <>
              <Selector
                etiqueta="Fuente"
                valor={c.fuente}
                deshabilitado={d}
                alCambiar={(v) =>
                  cambiar({ fuente: v as FolioConfig["fuente"] })
                }
                opciones={[
                  { valor: "helveticaNegrita", texto: "Helvetica negrita" },
                  { valor: "helvetica", texto: "Helvetica" },
                  {
                    valor: "courierNegrita",
                    texto: "Courier negrita (máquina de escribir)",
                  },
                ]}
              />
              <Deslizador
                etiqueta="Tamaño"
                valor={c.tamanoPt}
                min={6}
                max={72}
                paso={1}
                unidad="pt"
                deshabilitado={d}
                alCambiar={(n) => cambiar({ tamanoPt: n })}
              />
              <Campo etiqueta="Color" valor={c.color}>
                {(id) => (
                  <Input
                    id={id}
                    type="color"
                    className="h-9 p-1"
                    value={c.color}
                    disabled={d}
                    onChange={(e) => cambiar({ color: e.target.value })}
                  />
                )}
              </Campo>
              <Deslizador
                etiqueta="Opacidad"
                valor={c.opacidad}
                min={0}
                max={100}
                paso={1}
                unidad="%"
                deshabilitado={d}
                alCambiar={(n) => cambiar({ opacidad: n })}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Numeración</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {simulado ? (
            <p className="text-xs text-muted-foreground">
              {mecanico
                ? "Seis ruedas, solo números con ceros a la izquierda: 000001 a 999 999."
                : "Solo números, sin ceros a la izquierda."}
            </p>
          ) : (
            <Selector
              etiqueta="Contenido"
              valor={c.contenido}
              deshabilitado={d}
              alCambiar={(v) =>
                cambiar({ contenido: v as FolioConfig["contenido"] })
              }
              opciones={[
                { valor: "numero", texto: "Número (17)" },
                { valor: "letras", texto: "Letras (DIECISIETE)" },
                { valor: "ambos", texto: "Número y letras" },
              ]}
            />
          )}
          <Selector
            etiqueta="Sentido"
            valor={c.sentido}
            deshabilitado={d}
            alCambiar={(v) => cambiar({ sentido: v as FolioConfig["sentido"] })}
            opciones={[
              {
                valor: "ascendente",
                texto: "Ascendente",
              },
              {
                valor: "descendente",
                texto: "Descendente (desde la última hoja)",
              },
            ]}
          />
          <div className="grid grid-cols-2 gap-4">
            <CampoTexto
              etiqueta="Número inicial"
              tipo="number"
              valor={String(c.inicio)}
              deshabilitado={d}
              interpretar={entero("inicio")}
              alCambiar={cambiar}
            />
            {!simulado && (
              <CampoTexto
                etiqueta="Dígitos (ceros)"
                tipo="number"
                valor={String(c.digitos)}
                deshabilitado={d}
                interpretar={entero("digitos")}
                alCambiar={cambiar}
              />
            )}
          </div>
          {!simulado && (
            <CampoTexto
              etiqueta="Prefijo (opcional)"
              valor={c.prefijo}
              deshabilitado={d}
              interpretar={(texto) => siValido({ prefijo: texto })}
              alCambiar={cambiar}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
