// Conversion de coordenadas "como se ve la pagina" -> espacio de usuario PDF.
//
// En un PDF la pagina se MUESTRA recortada al CropBox y girada /Rotate grados en sentido
// HORARIO. pdf-lib dibuja siempre en el espacio de usuario SIN girar, y:
//   - page.getSize()/getWidth()/getHeight() devuelven el MediaBox (NO el CropBox ni el giro)
//   - page.getRotation().angle puede venir de un /Rotate heredado del arbol /Pages
//   - el parametro `rotate` de drawText/drawImage/drawRectangle gira en sentido ANTIhorario
//
// visualDePagina(page) devuelve el tamano visible (W x H, ya girado) y una funcion que
// convierte un punto visual (u desde la izquierda, v desde ARRIBA, en pt) a (x, y) de usuario,
// junto con el angulo que hay que pasar a `rotate` para que lo dibujado se lea derecho.
export function visualDePagina(page) {
  const r = (((page.getRotation().angle ?? 0) % 360) + 360) % 360;
  // CropBox efectivo = CropBox ∩ MediaBox (pdf-lib no hace la interseccion)
  const m = page.getMediaBox();
  const c = page.getCropBox();
  const x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y);
  const x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height);
  const gira = r === 90 || r === 270;
  const W = gira ? y1 - y0 : x1 - x0;
  const H = gira ? x1 - x0 : y1 - y0;
  const aUsuario = (u, v) => {
    switch (r) {
      case 0: return { x: x0 + u, y: y1 - v };
      case 90: return { x: x0 + v, y: y0 + u };
      case 180: return { x: x1 - u, y: y0 + v };
      case 270: return { x: x1 - v, y: y1 - u };
      default: throw new Error(`/Rotate no multiplo de 90: ${r}`);
    }
  };
  // matriz "cm" equivalente para content streams crudos (giro antihorario r + traslacion)
  const cm = (u, v) => {
    const { x, y } = aUsuario(u, v);
    const rad = (r * Math.PI) / 180, co = Math.round(Math.cos(rad)), si = Math.round(Math.sin(rad));
    return `${co} ${si} ${-si} ${co} ${x.toFixed(2)} ${y.toFixed(2)} cm`;
  };
  return { W, H, rotacion: r, aUsuario, cm, caja: { x0, y0, x1, y1 } };
}
