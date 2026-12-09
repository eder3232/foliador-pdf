"use client";
import { useState } from "react";
import { RotateCcw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CONFIG_POR_DEFECTO } from "@/lib/folio/config";
import {
  LARGO_MAXIMO_NOMBRE,
  normalizarNombre,
  plantillasDelNavegador,
} from "@/lib/plantillas";
import { estadoArchivo } from "@/machine/foliador";
import { Campo, Selector } from "./campos";
import { Foliador, useEnviar } from "./contexto";

/** Solo en el cliente (lee `localStorage` al iniciar): se monta con `ssr: false`. */
export default function TarjetaPlantillas() {
  const enviar = useEnviar();
  const config = Foliador.useSelector((s) => s.context.config);
  const d = Foliador.useSelector((s) => estadoArchivo(s) === "procesando");
  const [p] = useState(plantillasDelNavegador);
  const [nombres, setNombres] = useState(() => p.nombres());
  const [disponible, setDisponible] = useState(() => p.disponible);
  const [elegida, setElegida] = useState(() => nombres[0] ?? "");
  const [nombre, setNombre] = useState("");

  const refrescar = () => {
    const lista = p.nombres();
    setNombres(lista);
    setDisponible(p.disponible);
    setElegida((e) => (lista.includes(e) ? e : (lista[0] ?? "")));
  };

  const nombreLimpio = normalizarNombre(nombre);
  const existe = nombres.includes(nombreLimpio);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plantillas</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!disponible && (
          <p role="status" className="text-xs text-destructive">
            Este navegador no permite guardar (¿modo privado?). La app funciona,
            pero las plantillas y la última configuración no se recordarán.
          </p>
        )}
        {nombres.length > 0 && (
          <>
            <Selector
              etiqueta="Plantilla guardada"
              valor={elegida}
              deshabilitado={d}
              alCambiar={setElegida}
              opciones={nombres.map((n) => ({ valor: n, texto: n }))}
            />
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={d || !elegida}
                onClick={() => {
                  const c = p.leer(elegida);
                  if (c) enviar({ type: "CONFIG.CAMBIAR", cambio: c });
                }}
              >
                Aplicar
              </Button>
              <Button
                variant="outline"
                disabled={d || !elegida}
                aria-label={`Eliminar la plantilla ${elegida}`}
                onClick={() => {
                  p.eliminar(elegida);
                  refrescar();
                }}
              >
                <Trash2 aria-hidden /> Eliminar
              </Button>
            </div>
          </>
        )}
        <Campo etiqueta="Guardar la configuración actual como">
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                value={nombre}
                maxLength={LARGO_MAXIMO_NOMBRE}
                placeholder="Nombre de la plantilla"
                disabled={d || !disponible}
                onChange={(e) => setNombre(e.target.value)}
              />
              <Button
                variant="outline"
                disabled={d || !disponible || !nombreLimpio}
                onClick={() => {
                  if (p.guardar(nombreLimpio, config)) {
                    setElegida(nombreLimpio);
                    setNombre("");
                  }
                  refrescar();
                }}
              >
                <Save aria-hidden /> {existe ? "Reemplazar" : "Guardar"}
              </Button>
            </div>
          )}
        </Campo>
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          disabled={d}
          onClick={() =>
            enviar({ type: "CONFIG.CAMBIAR", cambio: CONFIG_POR_DEFECTO })
          }
        >
          <RotateCcw aria-hidden /> Valores de fábrica
        </Button>
      </CardContent>
    </Card>
  );
}
