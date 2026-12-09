// Lo que evoluciona página a página: deriva de posición y giro, y nivel de tinta.
import type { Variacion } from "../../layout";
import { azarDe } from "./azar";
import { RUEDAS } from "./maquina";
import { perfilDe, type Desgaste } from "./perfiles";

/** Constante de agotamiento: la tinta cae como exp(−k/6) con k = páginas desde la recarga. */
const TAU_TINTA = 6;
/** La recarga llega cada 8 a 15 páginas (sorteado en cada ciclo). */
export const CICLO_MINIMO = 8;
export const CICLO_MAXIMO = 15;

export interface EstadoPagina {
  /** Tinta disponible: 1 recién entintado, baja hasta la mínima del desgaste. */
  tinta: number;
  /** Páginas desde la última recarga. */
  desdeRecarga: number;
  /** Desplazamiento y giro, como fracción del máximo configurado (deriva lenta). */
  variacion: Variacion;
}

/**
 * Recorre el documento desde la primera página: cada paso es solo aritmética, así la vista
 * previa de la página 250 no dibuja las 249 anteriores. Cada página usa su propio generador,
 * por eso el estado de la página i no depende de cuántas se pidan.
 */
export function* recorrerDocumento(
  semilla: number,
  desgaste: Desgaste,
): Generator<EstadoPagina> {
  const { tintaMinima } = perfilDe(desgaste);
  const inicio = azarDe(semilla, "documento");
  const inclinacion = inicio.uniforme(-1, 1); // giro propio de este expediente
  let ciclo = inicio.entero(CICLO_MINIMO, CICLO_MAXIMO + 1);
  let k = inicio.entero(2, 7); // el expediente empieza con el sello ya usado
  let vx = 0;
  let vy = 0;
  let vr = 0;
  for (let i = 0; ; i++) {
    const r = azarDe(semilla, "deriva", i);
    // AR(1) con desvío estacionario 1: deriva suave y correlacionada.
    vx = 0.82 * vx + 0.572 * r.normal(0, 1);
    vy = 0.82 * vy + 0.572 * r.normal(0, 1);
    vr = 0.8 * vr + 0.6 * r.normal(0, 1);
    const variacion = {
      x: Math.tanh((vx + r.normal(0, 0.3)) / 2),
      y: Math.tanh((vy + r.normal(0, 0.3)) / 2),
      grados: Math.tanh((0.8 * inclinacion + vr + r.normal(0, 0.3)) / 2),
    };
    if (k >= ciclo) {
      k = 0;
      ciclo = azarDe(semilla, "ciclo", i).entero(
        CICLO_MINIMO,
        CICLO_MAXIMO + 1,
      );
    }
    yield {
      tinta: tintaMinima + (1 - tintaMinima) * Math.exp(-k / TAU_TINTA),
      desdeRecarga: k,
      variacion,
    };
    k++;
  }
}

export function estadoDePagina(
  semilla: number,
  indice: number,
  desgaste: Desgaste,
): EstadoPagina {
  const recorrido = recorrerDocumento(semilla, desgaste);
  for (let i = 0; i < indice; i++) recorrido.next();
  return recorrido.next().value as EstadoPagina;
}

/** Cada golpe del sello: presión, holgura de las ruedas y accidentes. */
export interface Golpe {
  /** Gradiente lineal de presión: dirección, pendiente y presión media. */
  angulo: number;
  gradiente: number;
  presion: number;
  dobleGolpe: boolean;
  arrastre: boolean;
  /** Desplazamiento del rebote, en mm. */
  dobleDx: number;
  dobleDy: number;
  /** Holgura de cada rueda en este golpe: mm y grados. */
  holguraY: number[];
  holguraGrados: number[];
}

export function golpeDePagina(
  semilla: number,
  indice: number,
  desgaste: Desgaste,
): Golpe {
  const perfil = perfilDe(desgaste);
  const r = azarDe(semilla, "golpe", indice);
  const angulo = r.uniforme(0, 2 * Math.PI);
  const gradiente = r.uniforme(0.1, 0.38);
  const presion = r.normal(1, 0.06);
  const u = r();
  const dobleGolpe = u < perfil.probDobleGolpe;
  const arrastre =
    !dobleGolpe && u < perfil.probDobleGolpe + perfil.probArrastre;
  const dobleDx = r.normal(0, 0.35);
  const dobleDy = r.normal(0, 0.35);
  const holguraY = Array.from(
    { length: RUEDAS },
    () => r.normal(0, 0.025) * perfil.desalineacion,
  );
  const holguraGrados = Array.from(
    { length: RUEDAS },
    () => r.normal(0, 0.2) * perfil.desalineacion,
  );
  return {
    angulo,
    gradiente,
    presion,
    dobleGolpe,
    arrastre,
    dobleDx,
    dobleDy,
    holguraY,
    holguraGrados,
  };
}
