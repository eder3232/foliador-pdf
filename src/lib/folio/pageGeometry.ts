/** Rectángulo PDF: esquina inferior izquierda (x, y) y tamaño, en puntos. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Datos crudos de una página, tal como vienen del PDF. */
export interface PaginaCruda {
  mediaBox: Rect;
  cropBox: Rect;
  /** /Rotate efectivo (heredado incluido). Puede ser negativo o mayor que 360. */
  rotate: number;
}

export type RotacionPagina = 0 | 90 | 180 | 270;

/**
 * Página "como se ve": recortada a CropBox ∩ MediaBox y girada /Rotate grados en sentido
 * horario. El espacio visible tiene el origen arriba a la izquierda: u hacia la derecha,
 * v hacia abajo, en puntos.
 */
export interface GeometriaVisible {
  ancho: number;
  alto: number;
  rotacion: RotacionPagina;
  /** Caja visible en el espacio de usuario sin girar. */
  caja: { x0: number; y0: number; x1: number; y1: number };
}

export function normalizarRotacion(rotate: number): RotacionPagina {
  const r = (((Math.round(rotate / 90) * 90) % 360) + 360) % 360;
  return r as RotacionPagina;
}

export function geometriaVisible(pagina: PaginaCruda): GeometriaVisible {
  const m = pagina.mediaBox;
  const c = pagina.cropBox;
  // Las cajas pueden venir con ancho o alto negativos (esquinas invertidas): normalizar.
  const mx0 = Math.min(m.x, m.x + m.width);
  const mx1 = Math.max(m.x, m.x + m.width);
  const my0 = Math.min(m.y, m.y + m.height);
  const my1 = Math.max(m.y, m.y + m.height);
  let x0 = Math.max(mx0, Math.min(c.x, c.x + c.width));
  let x1 = Math.min(mx1, Math.max(c.x, c.x + c.width));
  let y0 = Math.max(my0, Math.min(c.y, c.y + c.height));
  let y1 = Math.min(my1, Math.max(c.y, c.y + c.height));
  // Un CropBox que no se cruza con el MediaBox es inválido: los visores usan el MediaBox.
  if (x1 <= x0 || y1 <= y0) {
    [x0, x1, y0, y1] = [mx0, mx1, my0, my1];
  }
  const rotacion = normalizarRotacion(pagina.rotate);
  const gira = rotacion === 90 || rotacion === 270;
  return {
    ancho: gira ? y1 - y0 : x1 - x0,
    alto: gira ? x1 - x0 : y1 - y0,
    rotacion,
    caja: { x0, y0, x1, y1 },
  };
}

/** Punto visible (u desde la izquierda, v desde arriba) → espacio de usuario del PDF. */
export function aUsuario(
  g: GeometriaVisible,
  u: number,
  v: number,
): { x: number; y: number } {
  const { x0, y0, x1, y1 } = g.caja;
  switch (g.rotacion) {
    case 0:
      return { x: x0 + u, y: y1 - v };
    case 90:
      return { x: x0 + v, y: y0 + u };
    case 180:
      return { x: x1 - u, y: y0 + v };
    case 270:
      return { x: x1 - v, y: y1 - u };
  }
}
