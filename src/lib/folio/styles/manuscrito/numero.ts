// Composición del número: forma de la persona + variación de esta vez + espaciado visual +
// deriva por cansancio. Portado de `build_number` del laboratorio 03.
import { azarDe, type Azar } from "../../azar";
import {
  catmullRom,
  ESQUELETOS,
  alofonos,
  type Pieza,
  type Punto,
  type Trazo,
} from "./esqueletos";
import type { Persona } from "./persona";
import { ruidoDePaginas, ruidoSuave } from "./ruido";

/** Trazo listo para el lapicero: puntos en mm (y hacia abajo) e índices de las esquinas. */
export interface TrazoMm {
  pts: Punto[];
  esquinas: number[];
  /** Letra propia: tiempo real de cada punto (ms). Sin él, la velocidad sale del modelo. */
  t?: number[];
  /** Letra propia con lápiz: presión de cada punto en la escala de la persona, o -1. */
  presion?: number[];
}

export interface Dinamica {
  velocidad: number;
  alturaMm: number;
  /** Letra propia: velocidad típica de la persona (alturas/s) a la que corresponde v ≈ 0,75. */
  velocidadReferencia?: number;
}

/** Ruido correlacionado sobre los puntos de control; las esquinas compartidas se mueven juntas. */
function perturbar(trazo: Trazo, amp: number, azar: Azar, corr = 1): Trazo {
  const plano: Punto[] = [trazo[0][0]];
  const limites: number[] = [];
  for (const pieza of trazo) {
    plano.push(...pieza.slice(1));
    limites.push(plano.length - 1);
  }
  const nx = ruidoSuave(plano.length, corr, azar);
  const ny = ruidoSuave(plano.length, corr, azar);
  const movido = plano.map((p, i): Punto => [
    p[0] + nx[i] * amp,
    p[1] + ny[i] * amp,
  ]);
  const out: Trazo = [];
  let inicio = 0;
  for (const b of limites) {
    out.push(movido.slice(inicio, b + 1));
    inicio = b;
  }
  return out;
}

const estilos = new Map<string, Trazo[]>();

/** Deformación persistente de la persona para cada (dígito, alófono): "su" 3. */
function estiloDe(persona: Persona, d: string, alofono: string): Trazo[] {
  const clave = `${persona.semilla}|${d}|${alofono}`;
  const hecho = estilos.get(clave);
  if (hecho) return hecho;
  const r = azarDe(persona.semilla, "estilo", d, alofono);
  const trazos = ESQUELETOS[d][alofono].map((t) =>
    perturbar(t, persona.amplitudEstilo, r, 1.2),
  );
  const sx = 1 + r.normal(0, 0.06);
  const syArriba = r.normal(0, 0.04); // panza superior más alta o más baja
  const res = trazos.map((t) =>
    t.map((p) =>
      p.map(([x, y]): Punto => [x * sx, y + syArriba * Math.sin(Math.PI * y)]),
    ),
  );
  if (estilos.size > 400) estilos.clear();
  estilos.set(clave, res);
  return res;
}

/** Afín al azar + campo de deformación suave + ruido correlacionado. */
function deformar(trazos: Trazo[], r: Azar, J: number): Trazo[] {
  const A = [
    [1 + r.normal(0, 0.045 * J), r.normal(0, 0.035 * J)],
    [r.normal(0, 0.025 * J), 1 + r.normal(0, 0.035 * J)],
  ];
  const c: Punto = [0.28, 0.5];
  const ondas = Array.from({ length: 2 }, () => {
    const ang = r.uniforme(0, 2 * Math.PI);
    return {
      amp: r.normal(0, 0.018 * J),
      f: r.uniforme(1.5, 4),
      dv: [Math.cos(ang), Math.sin(ang)] as Punto,
      fase: r.uniforme(0, 2 * Math.PI),
      ang2: r.uniforme(0, 2 * Math.PI),
    };
  });
  return trazos.map((t) =>
    perturbar(t, 0.011 * J, r, 1).map((pieza) =>
      pieza.map(([px, py]): Punto => {
        let qx = A[0][0] * (px - c[0]) + A[0][1] * (py - c[1]) + c[0];
        let qy = A[1][0] * (px - c[0]) + A[1][1] * (py - c[1]) + c[1];
        for (const o of ondas) {
          const k = Math.sin(
            o.f * (px * Math.cos(o.ang2) + py * Math.sin(o.ang2)) * Math.PI +
              o.fase,
          );
          qx += o.amp * k * o.dv[0];
          qy += o.amp * k * o.dv[1];
        }
        return [qx, qy];
      }),
    ),
  );
}

function rotar([x, y]: Punto, grados: number, cx = 0, cy = 0): Punto {
  const a = (grados * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [
    dx * Math.cos(a) - dy * Math.sin(a) + cx,
    dx * Math.sin(a) + dy * Math.cos(a) + cy,
  ];
}

/** Pendiente mínima de la bandera del 1: más plana se lee como un 7. */
const BANDERA_MINIMA = (35 * Math.PI) / 180;

/** Gira la bandera del 1 (primera pieza, termina arriba) hasta la pendiente mínima. */
function banderaLegible(trazos: Trazo[]): Trazo[] {
  const [bandera, ...resto] = trazos[0];
  const [tx, ty] = bandera[bandera.length - 1];
  const [sx, sy] = bandera[0];
  const angulo = Math.atan2(ty - sy, tx - sx); // sobre la horizontal, hacia la cima
  if (angulo >= BANDERA_MINIMA) return trazos;
  const giro = BANDERA_MINIMA - angulo; // antihorario alrededor de la cima: baja el inicio
  const nueva = bandera.map(([x, y]): Punto => {
    const [dx, dy] = [x - tx, y - ty];
    return [
      tx + dx * Math.cos(giro) - dy * Math.sin(giro),
      ty + dx * Math.sin(giro) + dy * Math.cos(giro),
    ];
  });
  return [[nueva, ...resto], ...trazos.slice(1)];
}

/**
 * Cuánto mover la cifra `actual` para que el hueco VISUAL con la anterior sea `hueco`: el
 * mínimo por franjas de altura sobre las curvas ya inclinadas (la caja no sirve con letra
 * inclinada). Puntos en alturas, y hacia arriba.
 */
export function desplazamientoVisual(
  previos: Punto[],
  actual: Punto[],
  hueco: number,
): number {
  let mejor: number | undefined;
  for (let y0 = -0.15; y0 < 1.15; y0 += 0.08) {
    const a = previos.filter((p) => p[1] >= y0 && p[1] < y0 + 0.16);
    const b = actual.filter((p) => p[1] >= y0 && p[1] < y0 + 0.16);
    if (a.length && b.length) {
      const dl =
        Math.min(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0]));
      mejor = mejor === undefined ? dl : Math.min(mejor, dl);
    }
  }
  const minActual = Math.min(...actual.map((p) => p[0]));
  mejor ??= minActual - Math.max(...previos.map((p) => p[0]));
  // nunca más atrás que el inicio de la cifra anterior
  return Math.max(
    hueco - mejor,
    Math.min(...previos.map((p) => p[0])) + 0.25 - minActual,
  );
}

export function elegirAlofono(persona: Persona, d: string, r: Azar): string {
  const opciones = alofonos(d);
  if (opciones.length === 1 || r() < persona.consistencia)
    return persona.alofono[d];
  return opciones[r.entero(0, opciones.length)];
}

/**
 * Trazos del número en mm (y hacia abajo; origen al inicio de la línea base) y la dinámica
 * de esta página. `indice / total` mide el cansancio.
 */
export function construirNumero(
  texto: string,
  persona: Persona,
  alturaMm: number,
  semilla: number,
  indice: number,
  total: number,
): { trazos: TrazoMm[]; dinamica: Dinamica } {
  const r = azarDe(semilla, "numero", persona.semilla, indice);
  const f = (indice / Math.max(total - 1, 1)) * persona.cansancio;
  const animo = (etiqueta: string) =>
    ruidoDePaginas(persona.semilla, etiqueta, indice, 12);
  const inclinacion =
    persona.inclinacion + 4 * f + 1.3 * animo("animoInclinacion");
  const altura =
    alturaMm *
    persona.alturaRelativa *
    (1 - 0.07 * f) *
    (1 + 0.025 * animo("animoTamano"));
  const velocidad =
    persona.velocidad * (1 + 0.2 * f + 0.06 * animo("animoVelocidad"));
  const J = persona.variacion * (1 + 0.35 * f);
  const sh = Math.tan((inclinacion * Math.PI) / 180);

  let base = 0;
  const cifras: Trazo[][] = [];
  let previos: Punto[] | undefined; // puntos ya inclinados de la cifra anterior
  for (const d of texto) {
    const alofono = elegirAlofono(persona, d, r);
    let st = deformar(estiloDe(persona, d, alofono), r, J);
    const wx = persona.anchoRelativo * (1 + r.normal(0, 0.035 * J));
    st = st.map((t) => t.map((p) => p.map(([x, y]): Punto => [x * wx, y])));
    const xmin = Math.min(...st.flat(2).map((p) => p[0]));
    const sd = 1 + r.normal(0, 0.035 * J);
    const rd = r.normal(0, 1.6 * J);
    base += r.normal(0, 0.025 * J);
    const nueva = st.map((t) =>
      t.map((p) =>
        p.map(([x, y]): Punto => {
          let q: Punto = [(x - xmin) * sd, y * sd];
          q[0] += q[1] * sh; // inclinación
          q = rotar(q, rd, 0.3 * sd, 0); // giro propio de la cifra
          return [q[0], q[1] + base];
        }),
      ),
    );
    // Espaciado VISUAL: el hueco mínimo entre esta cifra y la anterior por franjas de altura,
    // sobre las curvas ya inclinadas (la caja no sirve con letra inclinada).
    const actual = nueva.flatMap((t) => t.flatMap((p) => catmullRom(p, 8)));
    let hueco = persona.espaciado + r.normal(0, 0.035 * J);
    if (r() < persona.probPegadas) hueco = r.uniforme(0.1, 0.14); // casi se tocan
    const desplazar = previos
      ? desplazamientoVisual(previos, actual, hueco)
      : 0;
    cifras.push(
      nueva.map((t) =>
        t.map((p) => p.map(([x, y]): Punto => [x + desplazar, y])),
      ),
    );
    previos = actual.map(([x, y]): Punto => [x + desplazar, y]);
  }

  const inclinacionBase = persona.inclinacionBase + r.normal(0, 1.0 * J);
  const trazos: TrazoMm[] = [];
  for (const [i, enPlano] of cifras.entries()) {
    let cifra = enPlano.map((t) =>
      t.map((p) => p.map((q) => rotar(q, inclinacionBase))),
    );
    // Al final de todas las rotaciones: es lo que se ve en la hoja.
    if (texto[i] === "1") cifra = banderaLegible(cifra);
    for (const t of cifra) {
      const pts: Punto[] = [];
      const esquinas: number[] = [];
      t.forEach((pieza: Pieza, k) => {
        const mm = pieza.map(([x, y]): Punto => [x * altura, -y * altura]); // a mm, y hacia abajo
        let curva = catmullRom(mm, 30);
        if (k > 0) {
          esquinas.push(pts.length - 1);
          curva = curva.slice(1);
        }
        pts.push(...curva);
      });
      // "Rabito" de salida: al levantar, la punta sigue y deja un ganchito tenue.
      if (r() < 0.25 + 0.2 * (velocidad - 1) && pts.length > 4) {
        const ult = pts[pts.length - 1];
        const ant = pts[pts.length - 4];
        const largo = Math.hypot(ult[0] - ant[0], ult[1] - ant[1]) + 1e-9;
        const tdir: Punto = [
          (ult[0] - ant[0]) / largo,
          (ult[1] - ant[1]) / largo,
        ];
        const ang = ((r() < 0.5 ? -1 : 1) * r.uniforme(25, 60) * Math.PI) / 180;
        const L = r.uniforme(0.15, 0.35);
        const dir2: Punto = [
          tdir[0] * Math.cos(ang) - tdir[1] * Math.sin(ang),
          tdir[0] * Math.sin(ang) + tdir[1] * Math.cos(ang),
        ];
        for (let i = 1; i < 8; i++) {
          const k = i / 7;
          pts.push([
            ult[0] + L * (k * (1 - k) * tdir[0] + k * k * dir2[0]),
            ult[1] + L * (k * (1 - k) * tdir[1] + k * k * dir2[1]),
          ]);
        }
      }
      trazos.push({ pts, esquinas });
    }
  }
  return { trazos, dinamica: { velocidad, alturaMm: altura } };
}
