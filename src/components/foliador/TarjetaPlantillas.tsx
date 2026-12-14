"use client";
// Plantillas (spec 0004), como última sección del Inspector (spec 0006).
import { useState } from "react";
import { RotateCcw, Save, Trash2 } from "lucide-react";
import { Alert, Button, TextField } from "@eder3232/forge-ui/core";
import { PropertyRow } from "@eder3232/forge-ui/app";
import { CONFIG_POR_DEFECTO } from "@/lib/folio/config";
import {
  LARGO_MAXIMO_NOMBRE,
  normalizarNombre,
  plantillasDelNavegador,
} from "@/lib/plantillas";
import { estadoArchivo } from "@/machine/foliador";
import { FilaSelector, Seccion } from "./filas";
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
    <Seccion title="Plantillas">
      {!disponible && (
        <Alert severity="error" role="status">
          Este navegador no permite guardar (¿modo privado?). La app funciona,
          pero las plantillas y la última configuración no se recordarán.
        </Alert>
      )}
      {nombres.length > 0 && (
        <>
          <FilaSelector
            etiqueta="Plantilla guardada"
            valor={elegida}
            deshabilitado={d}
            alCambiar={setElegida}
            opciones={nombres.map((n) => ({ value: n, label: n }))}
          />
          <div className="flex gap-2">
            <Button
              variant="contained"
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
              variant="outlined"
              color="neutral"
              startIcon={<Trash2 />}
              disabled={d || !elegida}
              aria-label={`Eliminar la plantilla ${elegida}`}
              onClick={() => {
                p.eliminar(elegida);
                refrescar();
              }}
            >
              Eliminar
            </Button>
          </div>
        </>
      )}
      <PropertyRow label="Guardar la configuración actual como" fullWidth>
        {(control) => (
          <div className="flex w-full items-center gap-2">
            <TextField
              {...control}
              className="flex-1"
              value={nombre}
              placeholder="Nombre de la plantilla"
              maxLength={LARGO_MAXIMO_NOMBRE}
              disabled={d || !disponible}
              onValueChange={setNombre}
            />
            <Button
              variant="outlined"
              startIcon={<Save />}
              disabled={d || !disponible || !nombreLimpio}
              onClick={() => {
                if (p.guardar(nombreLimpio, config)) {
                  setElegida(nombreLimpio);
                  setNombre("");
                }
                refrescar();
              }}
            >
              {existe ? "Reemplazar" : "Guardar"}
            </Button>
          </div>
        )}
      </PropertyRow>
      <div>
        <Button
          variant="text"
          color="neutral"
          startIcon={<RotateCcw />}
          disabled={d}
          onClick={() =>
            enviar({ type: "CONFIG.CAMBIAR", cambio: CONFIG_POR_DEFECTO })
          }
        >
          Valores de fábrica
        </Button>
      </div>
    </Seccion>
  );
}
