// Deriva lenta de posición y giro entre páginas, para los estilos que simulan a una persona
// (numerador, manuscrito): cada hoja queda parecida a la anterior, no al azar.
import { azarDe } from "./azar";
import type { Variacion } from "./layout";

/**
 * Recorre el documento desde la primera página. Cada página usa su propio generador, así
 * el valor de la página i no depende de cuántas se pidan ni en qué orden.
 * Los valores son fracciones del máximo configurado, en (-1, 1).
 */
export function* recorrerDeriva(semilla: number): Generator<Variacion> {
  const inclinacion = azarDe(semilla, "inclinacion").uniforme(-1, 1); // giro propio del expediente
  let vx = 0;
  let vy = 0;
  let vr = 0;
  for (let i = 0; ; i++) {
    const r = azarDe(semilla, "deriva", i);
    // AR(1) con desvío estacionario 1: deriva suave y correlacionada.
    vx = 0.82 * vx + 0.572 * r.normal(0, 1);
    vy = 0.82 * vy + 0.572 * r.normal(0, 1);
    vr = 0.8 * vr + 0.6 * r.normal(0, 1);
    yield {
      x: Math.tanh((vx + r.normal(0, 0.3)) / 2),
      y: Math.tanh((vy + r.normal(0, 0.3)) / 2),
      grados: Math.tanh((0.8 * inclinacion + vr + r.normal(0, 0.3)) / 2),
    };
  }
}

/**
 * Cursor sobre un recorrido: avanza en orden y, si se pide una página anterior, empieza
 * de nuevo. Procesar el documento en orden cuesta O(n); una vista previa suelta, O(i).
 */
export function cursor<T>(crear: () => Generator<T>): (indice: number) => T {
  let recorrido = crear();
  let siguiente = 0;
  let actual: T | undefined;
  return (indice) => {
    if (indice < siguiente - 1 || actual === undefined) {
      recorrido = crear();
      siguiente = 0;
    }
    if (indice === siguiente - 1 && actual !== undefined) return actual;
    while (siguiente <= indice) {
      actual = recorrido.next().value as T;
      siguiente++;
    }
    return actual as T;
  };
}
