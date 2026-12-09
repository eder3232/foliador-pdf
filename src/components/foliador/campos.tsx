"use client";
import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type Opcion = { valor: string; texto: string; deshabilitada?: boolean };

export function Campo({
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

export function Selector(props: {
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
