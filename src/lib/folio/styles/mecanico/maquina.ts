// Lo FIJO del numerador: igual en todas las páginas del expediente.
import { acotar, azarDe } from "../../azar";
import { rasterizarGlifo } from "./glifos";
import { perfilDe, type Desgaste } from "./perfiles";
import {
  crearMapa,
  desenfocar,
  distanciaAlBorde,
  ruidoValor,
  type Mapa,
} from "../../raster";

export const RUEDAS = 6;
/** Resolución de salida del sello. */
export const PPP = 300;
/** Sobremuestreo: el sello se dibuja a 3× y se reduce, así el borde áspero parece fibra. */
export const SOBREMUESTREO = 3;
export const PX_POR_MM = (PPP / 25.4) * SOBREMUESTREO;
/** Paso entre ruedas respecto del alto del dígito. */
export const PASO_RELATIVO = 2.85 / 4.4;

export interface Tipo {
  /** Forma del tipo de goma (0..1). */
  forma: Mapa;
  /** Cuánta tinta transfiere cada punto (≈ 1). */
  goma: Mapa;
}

export interface Maquina {
  alturaMm: number;
  desgaste: Desgaste;
  /** Desalineación fija por rueda, en mm y grados. */
  dy: number[];
  dx: number[];
  rot: number[];
  /** Asiento del trinquete: cada dígito de cada rueda queda un poco distinto (mm). */
  asiento: number[][];
  /** Altura radial (una rueda alta imprime siempre más cargada) e inclinación axial. */
  altura: number[];
  inclinacion: number[];
  tipo(rueda: number, digito: number): Tipo;
}

function crearMaquina(
  semilla: number,
  alturaMm: number,
  desgaste: Desgaste,
): Maquina {
  const perfil = perfilDe(desgaste);
  const r = azarDe(semilla, "maquina");
  const f = perfil.desalineacion;
  const porRueda = <T>(gen: () => T): T[] =>
    Array.from({ length: RUEDAS }, gen);
  const dy = porRueda(() => acotar(r.normal(0, 0.12), -0.28, 0.28) * f);
  const dx = porRueda(() => acotar(r.normal(0, 0.04), -0.1, 0.1) * f);
  const rot = porRueda(() => acotar(r.normal(0, 0.9), -1.8, 1.8) * f);
  const asiento = porRueda(() =>
    Array.from({ length: 10 }, () => r.normal(0, 0.035) * f),
  );
  const altura = porRueda(() => 1 + acotar(r.normal(0, 0.07), -0.14, 0.14) * f);
  const inclinacion = porRueda(
    () => acotar(r.normal(0, 0.09), -0.18, 0.18) * f,
  );

  const altoPx = alturaMm * PX_POR_MM;
  const formas = new Map<number, Mapa>();
  const tipos = new Map<string, Tipo>();

  function forma(digito: number): Mapa {
    let m = formas.get(digito);
    if (!m) {
      m = rasterizarGlifo(String(digito), altoPx);
      formas.set(digito, m);
    }
    return m;
  }

  function tipo(rueda: number, digito: number): Tipo {
    const clave = `${rueda}:${digito}`;
    const hecho = tipos.get(clave);
    if (hecho) return hecho;
    const base = forma(digito);
    const { w, h } = base;
    const a = azarDe(semilla, "desgaste", rueda, digito);
    // Textura fija de la superficie de la goma.
    const textura = ruidoValor(w, h, 0.6 * PX_POR_MM, a, 2);
    const goma = crearMapa(w, h);
    for (let i = 0; i < goma.d.length; i++)
      goma.d[i] = 1 + perfil.texturaGoma * textura.d[i];
    // Zona aplastada: transfiere menos tinta.
    if (a() < perfil.zonaAplastada) {
      const cy = a.uniforme(0.15, 0.85) * h;
      const cx = a.uniforme(0.2, 0.8) * w;
      const rad = a.uniforme(0.4, 0.8) * PX_POR_MM;
      const caida = a.uniforme(0.25, 0.45);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const d2 = (y - cy) ** 2 + (x - cx) ** 2;
          goma.d[y * w + x] *= 1 - caida * Math.exp(-d2 / (2 * rad * rad));
        }
      }
    }
    // Muescas en el borde (goma astillada): sin tinta.
    let m = base;
    const muescas = a.poisson(perfil.muescas);
    if (muescas > 0) {
      m = { w, h, d: base.d.slice() };
      const dentro = new Uint8Array(w * h);
      for (let i = 0; i < dentro.length; i++)
        dentro[i] = base.d[i] > 0.5 ? 1 : 0;
      const dist = distanciaAlBorde(dentro, w, h);
      const borde: number[] = [];
      for (let i = 0; i < dist.length; i++)
        if (dentro[i] && dist[i] <= 2.5) borde.push(i);
      for (let n = 0; n < muescas && borde.length > 0; n++) {
        const c = borde[a.entero(0, borde.length)];
        const cy = Math.floor(c / w);
        const cx = c % w;
        const rad = a.uniforme(0.06, 0.16) * PX_POR_MM;
        for (
          let y = Math.max(0, Math.floor(cy - rad));
          y <= Math.min(h - 1, cy + rad);
          y++
        ) {
          for (
            let x = Math.max(0, Math.floor(cx - rad));
            x <= Math.min(w - 1, cx + rad);
            x++
          ) {
            if ((y - cy) ** 2 + (x - cx) ** 2 < rad * rad) m.d[y * w + x] = 0;
          }
        }
      }
      m = desenfocar(m, 0.6);
    }
    const t = { forma: m, goma };
    tipos.set(clave, t);
    return t;
  }

  return {
    alturaMm,
    desgaste,
    dy,
    dx,
    rot,
    asiento,
    altura,
    inclinacion,
    tipo,
  };
}

let ultima: { clave: string; maquina: Maquina } | undefined;

/**
 * La máquina de un documento. Se guarda la última: la vista previa y el proceso de un mismo
 * documento la reutilizan, y sus tipos de goma se dibujan una sola vez.
 */
export function maquinaDe(
  semilla: number,
  alturaMm: number,
  desgaste: Desgaste,
): Maquina {
  const clave = `${semilla >>> 0}|${alturaMm}|${desgaste}`;
  if (ultima?.clave !== clave)
    ultima = { clave, maquina: crearMaquina(semilla, alturaMm, desgaste) };
  return ultima.maquina;
}
