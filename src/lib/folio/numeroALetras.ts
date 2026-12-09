const UNIDADES = [
  "CERO",
  "UNO",
  "DOS",
  "TRES",
  "CUATRO",
  "CINCO",
  "SEIS",
  "SIETE",
  "OCHO",
  "NUEVE",
  "DIEZ",
  "ONCE",
  "DOCE",
  "TRECE",
  "CATORCE",
  "QUINCE",
  "DIECISÉIS",
  "DIECISIETE",
  "DIECIOCHO",
  "DIECINUEVE",
  "VEINTE",
  "VEINTIUNO",
  "VEINTIDÓS",
  "VEINTITRÉS",
  "VEINTICUATRO",
  "VEINTICINCO",
  "VEINTISÉIS",
  "VEINTISIETE",
  "VEINTIOCHO",
  "VEINTINUEVE",
];
const DECENAS = [
  "",
  "",
  "",
  "TREINTA",
  "CUARENTA",
  "CINCUENTA",
  "SESENTA",
  "SETENTA",
  "OCHENTA",
  "NOVENTA",
];
const CENTENAS = [
  "",
  "CIENTO",
  "DOSCIENTOS",
  "TRESCIENTOS",
  "CUATROCIENTOS",
  "QUINIENTOS",
  "SEISCIENTOS",
  "SETECIENTOS",
  "OCHOCIENTOS",
  "NOVECIENTOS",
];

/** 1–999. `apocope` = "UN"/"VEINTIÚN"/"Y UN" delante de MIL o MILLONES. */
function hastaMil(n: number, apocope: boolean): string {
  if (n === 100) return "CIEN";
  const c = Math.floor(n / 100);
  const r = n % 100;
  const partes: string[] = [];
  if (c > 0) partes.push(CENTENAS[c]);
  if (r > 0) {
    let texto: string;
    if (r < 30) texto = UNIDADES[r];
    else {
      const u = r % 10;
      texto = DECENAS[Math.floor(r / 10)] + (u > 0 ? ` Y ${UNIDADES[u]}` : "");
    }
    if (apocope) {
      if (texto.endsWith("VEINTIUNO"))
        texto = texto.replace(/VEINTIUNO$/, "VEINTIÚN");
      else if (texto.endsWith("UNO")) texto = texto.replace(/UNO$/, "UN");
    }
    partes.push(texto);
  }
  return partes.join(" ");
}

/**
 * Número entero de 0 a 999 999 999 escrito en español, en mayúsculas y con tildes,
 * como se folia en letras ("CIENTO VEINTIUNO", "MIL", "UN MILLÓN DOSCIENTOS MIL").
 */
export function numeroALetras(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999) {
    throw new RangeError(`Fuera de rango: ${n}`);
  }
  if (n === 0) return UNIDADES[0];
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones > 0) {
    partes.push(
      millones === 1 ? "UN MILLÓN" : `${hastaMil(millones, true)} MILLONES`,
    );
  }
  if (miles > 0) {
    partes.push(miles === 1 ? "MIL" : `${hastaMil(miles, true)} MIL`);
  }
  if (resto > 0) partes.push(hastaMil(resto, false));
  return partes.join(" ");
}
