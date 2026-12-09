// Letra propia (spec 0005): el número se arma con muestras REALES de la persona. Sobre cada
// muestra va una deformación suave y pequeña (la variación auténtica ya está en las 5
// muestras); el espaciado, el cansancio y el ánimo son los del manuscrito procedural.
// Portado de `sintesis.js` del laboratorio 05.
import { acotar, azarDe, type Azar } from "../../azar";
import type { Punto } from "./esqueletos";
import { desplazamientoVisual, type Dinamica, type TrazoMm } from "./numero";
import {
  cajaDe,
  DIGITOS,
  estadisticas,
  muestrasLlenas,
  type Digito,
  type Dispositivo,
  type Estadisticas,
  type PerfilLetra,
} from "./perfil";
import { ruidoDePaginas } from "./ruido";
import {
  detectarEsquinas,
  remuestrearXY,
  suavizarXY,
  temporizar,
} from "./tiempos";

/** Presión media que se le atribuye a la persona (la del lápiz se normaliza a esta escala). */
const PRESION_TIPICA = 0.65;

interface TrazoMuestra {
  /** En alturas de dígito, y hacia ARRIBA, borde izquierdo de la muestra en x = 0. */
  pts: Punto[];
  t: number[];
  /** Presión relativa a la mediana de la persona, o -1. */
  p: number[];
}

export interface MuestraNormalizada {
  tipo: Dispositivo;
  trazos: TrazoMuestra[];
  ancho: number;
}

export interface Banco {
  muestras: Record<Digito, MuestraNormalizada[]>;
  est: Estadisticas;
  /** Semilla estable de la persona (su tinta, su ánimo): sale del propio perfil. */
  semilla: number;
}

/** Mouse: se conserva la forma (suavizada) y se reconstruye el tiempo con la ley 2/3. */
function retemporizar(trazos: TrazoMuestra[], azar: Azar): TrazoMuestra[] {
  return trazos.map((tr) => {
    if (tr.pts.length < 2) return { ...tr, p: tr.p.map(() => -1) };
    let pts = remuestrearXY(
      tr.pts.map(([x, y]) => ({ x, y })),
      0.01,
    );
    if (pts.length < 2) pts = tr.pts.map(([x, y]) => ({ x, y }));
    pts = suavizarXY(pts, 8);
    const tm = temporizar(pts, detectarEsquinas(pts), azar, 10.5);
    return {
      pts: tm.map((q): Punto => [q.x, q.y]),
      t: tm.map((q) => q.t),
      p: tm.map(() => -1),
    };
  });
}

function hashTexto(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function prepararBanco(perfil: PerfilLetra): Banco {
  const est = estadisticas(perfil);
  const H = est.alturaMediana;
  const semilla = hashTexto(perfil.creado);
  const muestras = {} as Banco["muestras"];
  for (const d of DIGITOS) {
    muestras[d] = muestrasLlenas(perfil, d).map((m, i) => {
      const c = cajaDe(m.trazos);
      // y hacia arriba en alturas; la línea base real se respeta, acotada a ±12 %.
      const fondo = -c.y1 / H;
      const corr = acotar(fondo, -0.12, 0.12) - fondo;
      let trazos: TrazoMuestra[] = m.trazos
        .filter((tr) => tr.length > 0)
        .map((tr) => {
          let pts = tr.map((q): Punto => [(q.x - c.x0) / H, -q.y / H + corr]);
          // El dedo es menos preciso que el lápiz: un poco de suavizado.
          if (m.tipo === "touch") {
            pts = suavizarXY(
              pts.map(([x, y]) => ({ x, y })),
              2,
            ).map((q): Punto => [q.x, q.y]);
          }
          return {
            pts,
            t: tr.map((q) => q.t),
            p: tr.map((q) => (q.p > 0 ? q.p / est.presionMediana : -1)),
          };
        });
      if (m.tipo === "mouse")
        trazos = retemporizar(trazos, azarDe(semilla, "mouse", d, i));
      return { tipo: m.tipo, trazos, ancho: c.ancho / H };
    });
  }
  return { muestras, est, semilla };
}

/**
 * Qué muestra usa cada cifra de cada página, en orden: nunca la que ocupó la misma posición
 * (unidades, decenas…) la última vez que apareció ese dígito, ni una ya usada en el mismo
 * número ("111"). Depende de las páginas anteriores: se recorre en orden (ver `cursor`).
 */
export function* recorrerElecciones(
  semilla: number,
  banco: Banco,
  textoDe: (indice: number) => string,
): Generator<number[]> {
  const previo = new Map<string, number>();
  for (let i = 0; ; i++) {
    const r = azarDe(semilla, "eleccion", i);
    const texto = textoDe(i);
    const usados = new Map<string, number[]>();
    const eleccion: number[] = [];
    for (let pos = 0; pos < texto.length; pos++) {
      const d = texto[pos] as Digito;
      const n = banco.muestras[d].length;
      const clave = `${texto.length - pos}:${d}`;
      const todas = Array.from({ length: n }, (_, j) => j);
      const yaUsadas = usados.get(d) ?? [];
      let candidatas = todas.filter(
        (j) => j !== previo.get(clave) && !yaUsadas.includes(j),
      );
      if (candidatas.length === 0)
        candidatas = todas.filter((j) => j !== previo.get(clave));
      if (candidatas.length === 0) candidatas = todas;
      const j = candidatas[r.entero(0, candidatas.length)];
      eleccion.push(j);
      previo.set(clave, j);
      usados.set(d, [...yaUsadas, j]);
    }
    yield eleccion;
  }
}

/**
 * Trazos del número en mm (y hacia abajo; origen al inicio de la línea base), con su tiempo
 * real, y la dinámica de esta página.
 */
export function construirNumeroPropio(
  texto: string,
  eleccion: number[],
  banco: Banco,
  alturaMm: number,
  cuidado: number,
  semilla: number,
  indice: number,
  total: number,
): { trazos: TrazoMm[]; dinamica: Dinamica } {
  const r = azarDe(semilla, "numeroPropio", indice);
  const c = acotar(cuidado, 0, 100) / 100;
  const V = 0.5 + 0.8 * c;
  const f = (indice / Math.max(total - 1, 1)) * (0.5 + c);
  const animo = (etiqueta: string) =>
    ruidoDePaginas(semilla, etiqueta, indice, 12);
  const sh = Math.tan(
    ((4 * f + 1.3 * animo("animoInclinacion")) * Math.PI) / 180,
  );
  const altura = alturaMm * (1 - 0.07 * f) * (1 + 0.025 * animo("animoTamano"));
  const velocidad =
    (1 + 0.2 * f + 0.06 * animo("animoVelocidad")) * (1 + r.normal(0, 0.06));

  // Campo suave común a todo el número.
  const campo = {
    ax: r.normal(0, 0.015 * V),
    ay: r.normal(0, 0.015 * V),
    fx: r.uniforme(1.2, 3),
    fy: r.uniforme(1.5, 3.5),
    px: r.uniforme(0, 2 * Math.PI),
    py: r.uniforme(0, 2 * Math.PI),
  };

  const cifras: TrazoMuestra[][] = [];
  let previos: Punto[] | undefined;
  for (let pos = 0; pos < texto.length; pos++) {
    const mu = banco.muestras[texto[pos] as Digito][eleccion[pos]];
    // Variación propia de esta vez, pequeña.
    const sc = 1 + r.normal(0, 0.035 * V);
    const scx = sc * (1 + r.normal(0, 0.03 * V));
    const rot = (r.normal(0, 1.5 * V) * Math.PI) / 180;
    const shd = r.normal(0, 0.03 * V);
    const dy = r.normal(0, 0.03 * V);
    const w = {
      ax: r.normal(0, 0.012 * V),
      ay: r.normal(0, 0.012 * V),
      fx: r.uniforme(2, 5),
      fy: r.uniforme(2, 5),
      px: r.uniforme(0, 2 * Math.PI),
      py: r.uniforme(0, 2 * Math.PI),
    };
    const [cx, cy] = [mu.ancho / 2, 0.5];
    const [cs, sn] = [Math.cos(rot), Math.sin(rot)];
    const nueva = mu.trazos.map((tr) => ({
      ...tr,
      pts: tr.pts.map(([x0, y0]): Punto => {
        const x = x0 + w.ax * Math.sin(w.fy * y0 + w.px);
        const y = y0 + w.ay * Math.sin(w.fx * x0 + w.py);
        let u = (x - cx) * scx;
        const v = (y - cy) * sc;
        u += shd * v + sh * (v + cy); // la deriva de inclinación crece con la altura
        return [u * cs - v * sn + cx, u * sn + v * cs + cy + dy];
      }),
    }));
    const actual = nueva.flatMap((tr) => tr.pts);
    let hueco = 0.2 + r.normal(0, 0.035 * V);
    if (r() < 0.03 + 0.15 * c) hueco = r.uniforme(0.1, 0.14); // casi se tocan
    const desplazar = previos
      ? desplazamientoVisual(previos, actual, hueco)
      : 0;
    cifras.push(
      nueva.map((tr) => ({
        ...tr,
        pts: tr.pts.map(([x, y]): Punto => [x + desplazar, y]),
      })),
    );
    previos = actual.map(([x, y]): Punto => [x + desplazar, y]);
  }

  // Giro global y paso a mm (y hacia abajo).
  const rotG = (r.normal(0, 0.7 * V) * Math.PI) / 180;
  const [cg, sg] = [Math.cos(rotG), Math.sin(rotG)];
  const trazos: TrazoMm[] = cifras.flat().map((tr) => ({
    pts: tr.pts.map(([x0, y0]): Punto => {
      const x = x0 + campo.ax * Math.sin(campo.fy * y0 + campo.px);
      const y = y0 + campo.ay * Math.sin(campo.fx * x0 * 0.5 + campo.py);
      return [(x * cg - y * sg) * altura, -(x * sg + y * cg) * altura];
    }),
    esquinas: [],
    t: tr.t,
    presion: tr.p.map((p) => (p < 0 ? -1 : Math.min(1.1, PRESION_TIPICA * p))),
  }));
  return {
    trazos,
    dinamica: {
      velocidad,
      alturaMm: altura,
      velocidadReferencia: banco.est.velocidadMediana,
    },
  };
}
