"use client";
// Dirección de "Mi letra" con un código QR para abrirla en el celular (spec 0005). El QR solo
// lleva la dirección: la letra nunca pasa por un servidor.
import { useId, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const SOLO_ESTA_PC = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/;

function CodigoQr({ texto }: { texto: string }) {
  const { tamano, ruta } = useMemo(() => {
    const m = QRCode.create(texto, { errorCorrectionLevel: "M" }).modules;
    let d = "";
    for (let f = 0; f < m.size; f++) {
      for (let c = 0; c < m.size; c++)
        if (m.get(f, c)) d += `M${c} ${f}h1v1h-1z`;
    }
    return { tamano: m.size, ruta: d };
  }, [texto]);
  return (
    <svg
      viewBox={`-2 -2 ${tamano + 4} ${tamano + 4}`}
      className="size-40 rounded-md bg-white"
      role="img"
      aria-label={`Código QR de ${texto}`}
      shapeRendering="crispEdges"
    >
      <path d={ruta} fill="#000" />
    </svg>
  );
}

export default function AbrirEnCelular() {
  const id = useId();
  const [direccion, setDireccion] = useState(
    () => `${window.location.origin}/letra`,
  );
  let host = "";
  try {
    host = new URL(direccion).hostname;
  } catch {
    // dirección a medio escribir
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm">
        Escanea el código con el celular (en la misma red wifi) para escribir
        tus números con el dedo o un lápiz.
      </p>
      {host && <CodigoQr texto={direccion} />}
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        Dirección
      </Label>
      <Input
        id={id}
        value={direccion}
        onChange={(e) => setDireccion(e.target.value)}
        spellCheck={false}
      />
      {SOLO_ESTA_PC.test(host) && (
        <p
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"
        >
          Esta dirección solo funciona en esta PC. Cambia «{host}» por la
          dirección de esta PC en la red (por ejemplo 192.168.1.20) para que el
          celular pueda abrirla.
        </p>
      )}
    </div>
  );
}
