// Perfil de letra de prueba (spec 0005): una "persona" ficticia hecha con los esqueletos del
// manuscrito procedural y tiempos de la ley de potencia 2/3, como el perfil demo del
// laboratorio 05. Así no hace falta versionar la letra de nadie.
import { azarDe } from "@/lib/folio/azar";
import {
  catmullRom,
  ESQUELETOS,
  type Punto,
} from "@/lib/folio/styles/manuscrito/esqueletos";
import {
  DIGITOS,
  MUESTRAS_POR_DIGITO,
  perfilVacio,
  type Dispositivo,
  type PerfilLetra,
  type PuntoCaptura,
} from "@/lib/folio/styles/manuscrito/perfil";
import { temporizar } from "@/lib/folio/styles/manuscrito/tiempos";

/** Trazos de una muestra, en unidades de guía (y hacia abajo, como en la pantalla), con tiempo. */
export function muestraDePrueba(
  digito: string,
  indice: number,
  semilla = 1,
  tipo: Dispositivo = "pen",
): PuntoCaptura[][] {
  const r = azarDe(semilla, "muestraPrueba", digito, indice);
  const alofono = Object.keys(ESQUELETOS[digito])[0];
  // Cada muestra difiere de las otras: escala, inclinación y un poco de ruido.
  const escala = 0.9 + r.normal(0, 0.04);
  const inclinacion = 0.12 + r.normal(0, 0.04);
  const [dx, dy] = [0.15 + r.normal(0, 0.03), r.normal(0, 0.03)];
  let t0 = 0;
  return ESQUELETOS[digito][alofono].map((trazo) => {
    const pts: Punto[] = [];
    const esquinas: number[] = [];
    trazo.forEach((pieza, k) => {
      const movida = pieza.map(([x, y]): Punto => [
        x + r.normal(0, 0.012),
        y + r.normal(0, 0.012),
      ]);
      let curva = catmullRom(movida, 24);
      if (k > 0) {
        esquinas.push(pts.length - 1);
        curva = curva.slice(1);
      }
      pts.push(...curva);
    });
    // a unidades de guía: y hacia abajo, línea base en 0
    const guia = pts.map(([x, y]) => ({
      x: dx + (x + inclinacion * y) * escala,
      y: dy - y * escala,
    }));
    const tm = temporizar(guia, esquinas, r);
    const salida = tm.map((q, i) => ({
      x: q.x,
      y: q.y,
      t: t0 + q.t,
      p:
        tipo === "pen"
          ? Math.min(
              1,
              Math.max(0.05, 0.5 + 0.15 * Math.sin(i / 7) + r.normal(0, 0.03)),
            )
          : -1,
    }));
    t0 = salida[salida.length - 1].t + r.uniforme(120, 260);
    return salida;
  });
}

export function perfilDePrueba(
  semilla = 1,
  tipo: Dispositivo = "pen",
): PerfilLetra {
  const perfil = perfilVacio("2026-12-09T00:00:00.000Z");
  for (const d of DIGITOS) {
    for (let i = 0; i < MUESTRAS_POR_DIGITO; i++) {
      perfil.muestras[d][i] = {
        tipo,
        trazos: muestraDePrueba(d, i, semilla, tipo),
      };
    }
  }
  return perfil;
}
