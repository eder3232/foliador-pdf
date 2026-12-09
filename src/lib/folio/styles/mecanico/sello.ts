// Una impresión del numerador: máscara de alfa lista para pintar la tinta con Multiply.
import { azarDe } from "../../azar";
import type { EstadoPagina, Golpe } from "./documento";
import {
  PASO_RELATIVO,
  PPP,
  PX_POR_MM,
  RUEDAS,
  SOBREMUESTREO,
  type Maquina,
} from "./maquina";
import { perfilDe, TINTAS, type Tinta } from "./perfiles";
import {
  crearMapa,
  desenfocar,
  desplazar,
  distanciaAlBorde,
  reducir,
  rotar,
  ruidoValor,
  smoothstep,
  type Mapa,
} from "../../raster";

const PT_POR_MM = 72 / 25.4;
/** Aire alrededor de los dígitos para la desalineación y los accidentes. */
const MARGEN_MM = 1.2;
export const FOLIO_MAXIMO_MECANICO = 10 ** RUEDAS - 1;

/** Caja de los seis dígitos, en puntos: la que ubica el layout. */
export function cajaSello(alturaMm: number): { ancho: number; alto: number } {
  return {
    ancho: RUEDAS * PASO_RELATIVO * alturaMm * PT_POR_MM,
    alto: alturaMm * PT_POR_MM,
  };
}

export interface SelloMecanico {
  /** Caja de los dígitos, en puntos. La imagen está centrada en ella. */
  ancho: number;
  alto: number;
  /** Imagen: tamaño en píxeles y en puntos. */
  w: number;
  h: number;
  anchoImagen: number;
  altoImagen: number;
  /** Alfa por píxel (0–255), fila 0 arriba. */
  alfa: Uint8Array;
  /** Color de la tinta (0–255). */
  color: readonly [number, number, number];
}

/** 1234567 → "1 234 567" (sin depender del idioma del sistema). */
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export function textoSello(numero: number): string {
  if (
    !Number.isInteger(numero) ||
    numero < 0 ||
    numero > FOLIO_MAXIMO_MECANICO
  ) {
    throw new RangeError(
      `El numerador tiene ${RUEDAS} ruedas: no puede imprimir el folio ${miles(numero)} (máximo ${miles(FOLIO_MAXIMO_MECANICO)}). Baje el número inicial o use el estilo digital.`,
    );
  }
  return String(numero).padStart(RUEDAS, "0");
}

/** Densidad de tinta del golpe, a la resolución sobremuestreada. Portado del laboratorio 01. */
function densidad(
  digitos: string,
  estado: EstadoPagina,
  golpe: Golpe,
  maq: Maquina,
  semilla: number,
  indice: number,
): Mapa {
  const perfil = perfilDe(maq.desgaste);
  const px = PX_POR_MM;
  const altoPx = maq.alturaMm * px;
  const paso = PASO_RELATIVO * altoPx;
  const marg = MARGEN_MM * px;
  const multiplo = (n: number) => Math.ceil(n / SOBREMUESTREO) * SOBREMUESTREO;
  const W = multiplo(RUEDAS * paso + 2 * marg);
  const H = multiplo(altoPx + 2 * marg);
  const x0 = (W - RUEDAS * paso) / 2;
  const r = azarDe(semilla, "ruido", indice);

  const tipo = crearMapa(W, H);
  const goma = crearMapa(W, H, 1);
  for (let i = 0; i < RUEDAS; i++) {
    const d = digitos.charCodeAt(i) - 48;
    const t = maq.tipo(i, d);
    // Una rueda "alta" imprime más cargada; la inclinación aclara siempre el mismo lado.
    const g = crearMapa(t.goma.w, t.goma.h);
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) {
        const xn = (2 * x) / (g.w - 1) - 1;
        g.d[y * g.w + x] =
          t.goma.d[y * g.w + x] * maq.altura[i] * (1 + maq.inclinacion[i] * xn);
      }
    }
    const grados = maq.rot[i] + golpe.holguraGrados[i];
    const m = rotar(t.forma, grados, 0);
    const gr = rotar(g, grados, 1);
    const cy = H / 2 + (maq.dy[i] + maq.asiento[i][d] + golpe.holguraY[i]) * px;
    const cx = x0 + (i + 0.5) * paso + maq.dx[i] * px;
    const ox = Math.round(cx - m.w / 2);
    const oy = Math.round(cy - m.h / 2);
    for (let y = Math.max(0, -oy); y < Math.min(m.h, H - oy); y++) {
      for (let x = Math.max(0, -ox); x < Math.min(m.w, W - ox); x++) {
        const v = m.d[y * m.w + x];
        if (v <= 0.01) continue;
        const k = (oy + y) * W + ox + x;
        if (v > tipo.d[k]) tipo.d[k] = v;
        goma.d[k] = gr.d[y * gr.w + x];
      }
    }
  }

  // Presión: gradiente lineal en una dirección al azar; actúa sobre la tinta, los huecos y el
  // grosor del trazo (más presión, goma más aplastada).
  const ca = Math.cos(golpe.angulo);
  const sa = Math.sin(golpe.angulo);
  const P = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const proy = ((x - W / 2) * ca + (y - H / 2) * sa) / (W / 2);
      P[y * W + x] = golpe.presion * (1 + golpe.gradiente * proy);
    }
  }
  const L = estado.tinta;
  const cob = perfil.cobertura;

  // Contorno real: umbral del tipo suavizado, con ruido fino de fibra.
  const suave = desenfocar(tipo, 0.06 * px);
  const fibra = ruidoValor(W, H, 0.05 * px, r, 2);
  const dentro = new Uint8Array(W * H);
  for (let k = 0; k < tipo.d.length; k++) {
    const thr =
      0.5 - 0.22 * (P[k] - 1) - 0.12 * (L - 0.7) + 0.1 * cob * fibra.d[k];
    tipo.d[k] = smoothstep(thr - 0.06, thr + 0.06, suave.d[k]);
    dentro[k] = tipo.d[k] > 0.5 ? 1 : 0;
  }

  // Bordes cargados: la goma comprimida empuja la tinta hacia el contorno.
  const distPx = distanciaAlBorde(dentro, W, H);
  const lo = ruidoValor(W, H, 1.6 * px, r, 2);
  const mid = ruidoValor(W, H, 0.35 * px, r, 2);
  const fine = ruidoValor(W, H, 0.09 * px, r, 2);
  const sobretinta =
    estado.desdeRecarga === 0 ? 1 : estado.desdeRecarga === 1 ? 0.4 : 0;
  const dens = crearMapa(W, H);
  const cargaBorde = 0.42 + 0.25 * (1 - L);
  for (let k = 0; k < dens.d.length; k++) {
    if (tipo.d[k] <= 0) continue;
    const q = L * P[k] * goma.d[k];
    const borde = 1 + cargaBorde * Math.exp(-distPx[k] / px / 0.065);
    const moteado = 1 + cob * (0.11 * lo.d[k] + 0.07 * mid.d[k]);
    // Los huecos aparecen donde hay poca tinta potencial, no al azar.
    const v = 0.55 * fine.d[k] + 0.45 * mid.d[k];
    const qb = Math.min(1.5, Math.max(0, q * borde));
    const umbral =
      -2.4 + 3.1 * Math.min(1, Math.max(0, 1 - qb)) - 1.2 * (1 - cob);
    const huecos = smoothstep(umbral - 0.15, umbral + 0.25, v);
    dens.d[k] =
      tipo.d[k] *
      Math.min(1.15, Math.max(0, q)) *
      borde *
      moteado *
      huecos *
      (1 + 0.08 * sobretinta);
  }

  if (golpe.dobleGolpe) {
    const eco = desplazar(dens, golpe.dobleDx * px, golpe.dobleDy * px);
    const parcial = ruidoValor(W, H, 0.4 * px, r, 2);
    for (let k = 0; k < dens.d.length; k++) {
      dens.d[k] += 0.32 * eco.d[k] * smoothstep(-0.8, 0.6, parcial.d[k]);
    }
  }
  if (golpe.arrastre) {
    const acc = crearMapa(W, H);
    const n = 8;
    for (let s = 1; s <= n; s++) {
      const paso = s * 0.06 * px;
      const sh = desplazar(dens, ca * paso, sa * paso);
      for (let k = 0; k < acc.d.length; k++)
        acc.d[k] += sh.d[k] * (1 - s / (n + 1));
    }
    for (let k = 0; k < dens.d.length; k++)
      dens.d[k] += ((0.18 * acc.d[k]) / n) * 3;
  }
  for (let k = 0; k < dens.d.length; k++)
    dens.d[k] = Math.min(1.9, Math.max(0, dens.d[k]));
  return dens;
}

/** Dibuja el sello de una página: sin efectos de papel ni escaneo (el papel es el PDF). */
export function dibujarSello(
  numero: number,
  estado: EstadoPagina,
  golpe: Golpe,
  maq: Maquina,
  tinta: Tinta,
  semilla: number,
  indice: number,
): SelloMecanico {
  const digitos = textoSello(numero);
  const d4 = densidad(digitos, estado, golpe, maq, semilla, indice);
  let d1 = reducir(d4, SOBREMUESTREO);
  // La tinta se absorbe en el papel: sangrado leve y halo.
  const sobretinta =
    estado.desdeRecarga === 0 ? 1 : estado.desdeRecarga === 1 ? 0.4 : 0;
  d1 = desenfocar(d1, 0.35 + 0.15 * sobretinta);
  const halo = desenfocar(d1, 1.6);
  const grano = ruidoValor(d1.w, d1.h, 3, azarDe(semilla, "grano", indice), 2);
  const color = TINTAS[tinta];
  // Luminancia de la tinta: el alfa reproduce Beer-Lambert (papel · T^d) pintando color
  // plano con Multiply: a = (1 − T^d) / (1 − T).
  const tl = (0.3 * color[0] + 0.59 * color[1] + 0.11 * color[2]) / 255;
  const alfa = new Uint8Array(d1.w * d1.h);
  for (let k = 0; k < alfa.length; k++) {
    let d = (d1.d[k] + 0.1 * halo.d[k]) * (1 + 0.06 * grano.d[k]);
    d = 1.15 * Math.tanh(Math.max(0, d) / 1.15); // saturación: el violeta sigue violeta
    const a = (1 - tl ** d) / (1 - tl);
    alfa[k] = Math.round(Math.min(1, Math.max(0, a)) * 255);
  }
  const caja = cajaSello(maq.alturaMm);
  return {
    ...caja,
    w: d1.w,
    h: d1.h,
    anchoImagen: (d1.w * 72) / PPP,
    altoImagen: (d1.h * 72) / PPP,
    alfa,
    color,
  };
}
