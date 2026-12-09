// Dígitos como trazos en orden real de escritura (laboratorio 03). Unidades: alto de la
// cifra = 1, línea base en y = 0, y hacia ARRIBA. Un trazo es una lista de piezas
// Catmull-Rom; piezas seguidas comparten el punto de unión (una esquina: la mano casi se
// detiene ahí). Cada dígito puede tener varias formas (alófonos).

export type Punto = [number, number];
export type Pieza = Punto[];
export type Trazo = Pieza[];

export const ESQUELETOS: Record<string, Record<string, Trazo[]>> = {
  "0": {
    // empieza arriba, baja por la izquierda (antihorario) y cierra arriba con sobrepaso
    cerrado: [
      [
        [
          [0.38, 0.97],
          [0.18, 0.9],
          [0.05, 0.62],
          [0.07, 0.22],
          [0.24, 0.0],
          [0.45, 0.08],
          [0.56, 0.42],
          [0.51, 0.8],
          [0.36, 0.99],
          [0.21, 0.94],
        ],
      ],
    ],
    abierto: [
      [
        [
          [0.4, 0.96],
          [0.19, 0.91],
          [0.06, 0.62],
          [0.07, 0.22],
          [0.25, 0.0],
          [0.46, 0.09],
          [0.56, 0.43],
          [0.52, 0.8],
          [0.42, 0.95],
        ],
      ],
    ],
  },
  "1": {
    gancho: [
      [
        [
          [0.07, 0.74],
          [0.19, 0.86],
          [0.3, 1.0],
        ],
        [
          [0.3, 1.0],
          [0.29, 0.5],
          [0.27, 0.0],
        ],
      ],
    ],
    ganchoCorto: [
      [
        [
          [0.14, 0.83],
          [0.22, 0.91],
          [0.29, 1.0],
        ],
        [
          [0.29, 1.0],
          [0.28, 0.5],
          [0.27, 0.0],
        ],
      ],
    ],
  },
  "2": {
    esquina: [
      [
        [
          [0.04, 0.74],
          [0.13, 0.92],
          [0.31, 0.995],
          [0.49, 0.9],
          [0.52, 0.7],
          [0.41, 0.46],
          [0.2, 0.2],
          [0.02, 0.01],
        ],
        [
          [0.02, 0.01],
          [0.3, 0.03],
          [0.6, 0.0],
        ],
      ],
    ],
    redondo: [
      [
        [
          [0.04, 0.74],
          [0.13, 0.92],
          [0.31, 0.995],
          [0.49, 0.9],
          [0.52, 0.7],
          [0.41, 0.46],
          [0.17, 0.17],
          [0.05, 0.04],
          [0.11, 0.0],
          [0.32, 0.04],
          [0.6, 0.01],
        ],
      ],
    ],
  },
  "3": {
    curvo: [
      [
        [
          [0.05, 0.85],
          [0.22, 0.99],
          [0.42, 0.97],
          [0.5, 0.8],
          [0.42, 0.62],
          [0.21, 0.53],
        ],
        [
          [0.21, 0.53],
          [0.44, 0.47],
          [0.56, 0.27],
          [0.48, 0.07],
          [0.27, 0.0],
          [0.02, 0.1],
        ],
      ],
    ],
    techoPlano: [
      [
        [
          [0.04, 0.98],
          [0.3, 0.99],
          [0.52, 0.98],
        ],
        [
          [0.52, 0.98],
          [0.36, 0.76],
          [0.2, 0.56],
        ],
        [
          [0.2, 0.56],
          [0.42, 0.52],
          [0.56, 0.3],
          [0.48, 0.08],
          [0.27, 0.0],
          [0.02, 0.1],
        ],
      ],
    ],
  },
  "4": {
    // abierto: diagonal y barra en un trazo; la vertical aparte, sin tocar arriba
    abierto: [
      [
        [
          [0.33, 1.0],
          [0.17, 0.64],
          [0.02, 0.33],
        ],
        [
          [0.02, 0.33],
          [0.3, 0.335],
          [0.6, 0.34],
        ],
      ],
      [
        [
          [0.47, 0.76],
          [0.455, 0.38],
          [0.44, -0.02],
        ],
      ],
    ],
    cerrado: [
      [
        [
          [0.43, 1.0],
          [0.22, 0.66],
          [0.02, 0.32],
        ],
        [
          [0.02, 0.32],
          [0.3, 0.325],
          [0.6, 0.33],
        ],
      ],
      [
        [
          [0.43, 1.0],
          [0.425, 0.5],
          [0.415, -0.02],
        ],
      ],
    ],
  },
  "5": {
    // bajada y panza en un trazo; la bandera de arriba al final
    normal: [
      [
        [
          [0.13, 0.98],
          [0.09, 0.58],
        ],
        [
          [0.09, 0.58],
          [0.26, 0.64],
          [0.46, 0.57],
          [0.55, 0.35],
          [0.48, 0.1],
          [0.29, 0.0],
          [0.1, 0.03],
          [0.0, 0.13],
        ],
      ],
      [
        [
          [0.13, 0.99],
          [0.34, 1.0],
          [0.56, 1.0],
        ],
      ],
    ],
  },
  "6": {
    normal: [
      [
        [
          [0.47, 0.98],
          [0.27, 0.85],
          [0.1, 0.57],
          [0.05, 0.24],
          [0.18, 0.02],
          [0.38, 0.0],
          [0.53, 0.16],
          [0.49, 0.42],
          [0.3, 0.5],
          [0.12, 0.41],
          [0.07, 0.29],
        ],
      ],
    ],
  },
  "7": {
    simple: [
      [
        [
          [0.03, 0.97],
          [0.3, 0.99],
          [0.57, 0.98],
        ],
        [
          [0.57, 0.98],
          [0.39, 0.55],
          [0.23, 0.0],
        ],
      ],
    ],
    cruzado: [
      [
        [
          [0.03, 0.97],
          [0.3, 0.99],
          [0.57, 0.98],
        ],
        [
          [0.57, 0.98],
          [0.39, 0.55],
          [0.23, 0.0],
        ],
      ],
      [
        [
          [0.17, 0.5],
          [0.36, 0.515],
          [0.56, 0.52],
        ],
      ],
    ],
    conPico: [
      [
        [
          [0.02, 0.8],
          [0.03, 0.97],
        ],
        [
          [0.03, 0.97],
          [0.3, 0.99],
          [0.57, 0.98],
        ],
        [
          [0.57, 0.98],
          [0.39, 0.55],
          [0.23, 0.0],
        ],
      ],
    ],
  },
  "8": {
    // una "S" con retorno, empezando arriba a la derecha
    s: [
      [
        [
          [0.48, 0.89],
          [0.31, 0.995],
          [0.11, 0.91],
          [0.1, 0.69],
          [0.3, 0.55],
          [0.5, 0.41],
          [0.55, 0.16],
          [0.36, 0.0],
          [0.1, 0.04],
          [0.05, 0.24],
          [0.22, 0.46],
          [0.42, 0.62],
          [0.5, 0.82],
          [0.38, 0.985],
          [0.27, 0.96],
        ],
      ],
    ],
  },
  "9": {
    recta: [
      [
        [
          [0.5, 0.84],
          [0.36, 0.98],
          [0.14, 0.93],
          [0.05, 0.74],
          [0.14, 0.56],
          [0.34, 0.51],
          [0.5, 0.65],
          [0.53, 0.9],
        ],
        [
          [0.53, 0.9],
          [0.5, 0.45],
          [0.46, 0.0],
        ],
      ],
    ],
    sinEsquina: [
      [
        [
          [0.5, 0.84],
          [0.36, 0.98],
          [0.14, 0.93],
          [0.05, 0.74],
          [0.14, 0.56],
          [0.34, 0.51],
          [0.5, 0.63],
          [0.53, 0.78],
          [0.51, 0.45],
          [0.47, 0.0],
        ],
      ],
    ],
  },
};

export const alofonos = (digito: string) => Object.keys(ESQUELETOS[digito]);

/** Spline Catmull-Rom centrípeta (alfa 0,5) que pasa por los puntos; `n` muestras por tramo. */
export function catmullRom(P: Punto[], n = 26): Punto[] {
  if (P.length === 2) {
    return Array.from({ length: n }, (_, i): Punto => {
      const t = i / (n - 1);
      return [P[0][0] * (1 - t) + P[1][0] * t, P[0][1] * (1 - t) + P[1][1] * t];
    });
  }
  const a = P[0];
  const b = P[1];
  const y = P[P.length - 1];
  const z = P[P.length - 2];
  const ext: Punto[] = [
    [2 * a[0] - b[0], 2 * a[1] - b[1]],
    ...P,
    [2 * y[0] - z[0], 2 * y[1] - z[1]],
  ];
  const out: Punto[] = [];
  const dist = (p: Punto, q: Punto) =>
    Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), 1e-6) ** 0.5;
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const t0 = 0;
    const t1 = t0 + dist(p0, p1);
    const t2 = t1 + dist(p1, p2);
    const t3 = t2 + dist(p2, p3);
    const ultimo = i === ext.length - 3;
    // Sin el extremo final (lo pone el tramo siguiente), salvo en el último tramo.
    const cuantos = ultimo ? n : n - 1;
    for (let k = 0; k < cuantos; k++) {
      const t = t1 + ((t2 - t1) * k) / (n - 1);
      const mezcla = (u0: number, u1: number, A: Punto, B: Punto): Punto => {
        const w0 = (u1 - t) / (u1 - u0);
        const w1 = (t - u0) / (u1 - u0);
        return [w0 * A[0] + w1 * B[0], w0 * A[1] + w1 * B[1]];
      };
      const A1 = mezcla(t0, t1, p0, p1);
      const A2 = mezcla(t1, t2, p1, p2);
      const A3 = mezcla(t2, t3, p2, p3);
      const B1 = mezcla(t0, t2, A1, A2);
      const B2 = mezcla(t1, t3, A2, A3);
      out.push(mezcla(t1, t2, B1, B2));
    }
  }
  return out;
}
