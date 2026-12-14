"use client";
// Filas del Inspector del panel de configuración (spec 0006): etiqueta a la izquierda, control a
// la derecha y «Restablecer» cuando el valor difiere del de fábrica.
import type { ReactNode } from "react";
import {
  formatNumber,
  Select,
  SimpleNumberInput,
  Slider,
  type SelectOption,
} from "@eder3232/forge-ui/core";
import {
  InspectorSection,
  PropertyRow,
  type InspectorSectionProps,
} from "@eder3232/forge-ui/app";

/** El mismo ancho de etiquetas en todas las secciones, para que queden alineadas. */
const ANCHO_ETIQUETA = "8.5rem";

/** Lo que una fila necesita para marcar «modificado» y restablecer. */
export interface Restablecible {
  name?: string;
  modified?: boolean;
  onReset?: () => void;
  factoryValue?: ReactNode;
}

export function Seccion(props: Omit<InspectorSectionProps, "labelWidth">) {
  return <InspectorSection labelWidth={ANCHO_ETIQUETA} {...props} />;
}

/** Texto de ayuda a todo el ancho de la sección. */
export function Nota({ children }: { children: ReactNode }) {
  return <p className="text-caption text-muted-foreground">{children}</p>;
}

export function FilaSelector<V extends string>({
  etiqueta,
  valor,
  opciones,
  deshabilitado,
  alCambiar,
  ...restablecer
}: {
  etiqueta: string;
  valor: V;
  opciones: readonly SelectOption<V>[];
  deshabilitado: boolean;
  alCambiar: (v: V) => void;
} & Restablecible) {
  return (
    <PropertyRow label={etiqueta} {...restablecer}>
      {(control) => (
        <Select<V>
          {...control}
          aria-label={etiqueta}
          value={valor}
          options={opciones}
          disabled={deshabilitado}
          onValueChange={alCambiar}
        />
      )}
    </PropertyRow>
  );
}

const decimalesDe = (paso: number) =>
  paso >= 1 ? 0 : Math.min(2, Math.ceil(-Math.log10(paso) - 1e-9));

/** "0.30 cm", con los decimales del paso. */
export const conUnidad = (n: number, paso: number, unidad: string) => {
  const d = decimalesDe(paso);
  const texto = formatNumber(n, { minDecimals: d, maxDecimals: d });
  return unidad ? `${texto} ${unidad}` : texto;
};

interface Rango {
  min: number;
  max: number;
  paso: number;
}

/** Un deslizador con su valor (o un nombre, como «Gastado») a la derecha. */
export function FilaDeslizador({
  etiqueta,
  valor,
  min,
  max,
  paso,
  unidad = "",
  texto,
  ayuda,
  deshabilitado,
  alCambiar,
  ...restablecer
}: {
  etiqueta: string;
  valor: number;
  unidad?: string;
  /** Texto a mostrar en lugar del número. */
  texto?: (n: number) => string;
  ayuda?: ReactNode;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
} & Rango &
  Restablecible) {
  return (
    <PropertyRow label={etiqueta} helperText={ayuda} {...restablecer}>
      {(control) => (
        <Slider
          {...control}
          value={valor}
          min={min}
          max={max}
          step={paso}
          valueLabel={(n) => texto?.(n) ?? conUnidad(n, paso, unidad)}
          getAriaValueText={(n) => texto?.(n) ?? conUnidad(n, paso, unidad)}
          disabled={deshabilitado}
          onValueChange={alCambiar}
        />
      )}
    </PropertyRow>
  );
}

/**
 * Posición: el deslizador para ajustar mirando la vista previa y, al lado, el número exacto. El
 * número admite todo el rango válido (`limite`), aunque el deslizador abarque menos.
 */
export function FilaPosicion({
  etiqueta,
  valor,
  min,
  max,
  paso,
  limite,
  unidad,
  deshabilitado,
  alCambiar,
  ...restablecer
}: {
  etiqueta: string;
  valor: number;
  limite: { min: number; max: number };
  unidad: string;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
} & Rango &
  Restablecible) {
  return (
    <PropertyRow label={etiqueta} fullWidth {...restablecer}>
      {(control) => (
        <div className="flex w-full items-center gap-3">
          <Slider
            aria-label={etiqueta}
            value={Math.min(max, Math.max(min, valor))}
            min={min}
            max={max}
            step={paso}
            getAriaValueText={(n) => conUnidad(n, paso, unidad)}
            disabled={deshabilitado}
            onValueChange={alCambiar}
            className="flex-1"
          />
          <SimpleNumberInput
            {...control}
            fullWidth={false}
            className="w-28 shrink-0"
            value={valor}
            min={limite.min}
            max={limite.max}
            step={paso}
            decimals={decimalesDe(paso)}
            suffix={unidad}
            stepper="buttons"
            align="end"
            disabled={deshabilitado}
            onValueChange={(n) =>
              n !== null && n >= limite.min && n <= limite.max && alCambiar(n)
            }
          />
        </div>
      )}
    </PropertyRow>
  );
}

/** Número entero (número inicial, dígitos): se acepta solo si está en el rango. */
export function FilaEntero({
  etiqueta,
  valor,
  min,
  max,
  deshabilitado,
  alCambiar,
  ...restablecer
}: {
  etiqueta: string;
  valor: number;
  min: number;
  max: number;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
} & Restablecible) {
  return (
    <PropertyRow label={etiqueta} {...restablecer}>
      {(control) => (
        <SimpleNumberInput
          {...control}
          value={valor}
          min={min}
          max={max}
          step={1}
          stepper="buttons"
          disabled={deshabilitado}
          onValueChange={(n) =>
            n !== null &&
            Number.isInteger(n) &&
            n >= min &&
            n <= max &&
            alCambiar(n)
          }
        />
      )}
    </PropertyRow>
  );
}
