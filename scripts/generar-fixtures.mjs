// Genera los PDFs de prueba en tests/fixtures/ (deterministas; no se versionan).
//   geometria.pdf  — casos difíciles de geometría: /Rotate 0/90/180/270, -90, heredado,
//                    CropBox desplazado, CropBox mayor que MediaBox, MediaBox con origen negativo.
//   largo-300.pdf  — 300 páginas con texto y tamaños mezclados (A4, A4 apaisado, carta, oficio).
//   cifrado.pdf    — 3 páginas protegidas con contraseña de propietario y apertura vacía
//                    (los PDF "protegidos" de entidades públicas).
// Adaptado de laboratorio/06-integracion-pdf/06-rotacion-cropbox.mjs.
import fs from "node:fs";
import path from "node:path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFName,
  PDFNumber,
} from "@cantoo/pdf-lib";

const SALIDA = path.join(import.meta.dirname, "..", "tests", "fixtures");
fs.mkdirSync(SALIDA, { recursive: true });

export const CASOS_GEOMETRIA = [
  { nombre: "rot0", rot: 0 },
  { nombre: "rot90", rot: 90 },
  { nombre: "rot180", rot: 180 },
  { nombre: "rot270", rot: 270 },
  {
    nombre: "crop-desplazado",
    rot: 0,
    media: [0, 0, 700, 1000],
    crop: [80, 120, 675, 962],
  },
  {
    nombre: "rot90+crop",
    rot: 90,
    media: [0, 0, 700, 1000],
    crop: [80, 120, 675, 962],
  },
  { nombre: "rot-heredado-270", rot: null, heredado: 270 },
  { nombre: "mediabox-origen-negativo", rot: 0, media: [-300, -421, 295, 421] },
  { nombre: "rot-negativo-90", rot: -90 },
  {
    nombre: "crop-mayor-que-media",
    rot: 0,
    media: [0, 0, 595, 842],
    crop: [-50, -50, 700, 900],
  },
];

async function geometria() {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  for (const c of CASOS_GEOMETRIA) {
    const [mx, my, mX, mY] = c.media ?? [0, 0, 595.28, 841.89];
    const pg = doc.addPage([mX - mx, mY - my]);
    pg.setMediaBox(mx, my, mX - mx, mY - my);
    if (c.crop)
      pg.setCropBox(
        c.crop[0],
        c.crop[1],
        c.crop[2] - c.crop[0],
        c.crop[3] - c.crop[1],
      );
    for (let y = my; y < mY; y += 50)
      pg.drawLine({
        start: { x: mx, y },
        end: { x: mX, y },
        color: rgb(0.85, 0.85, 0.85),
        thickness: 0.5,
      });
    pg.drawText(`caso: ${c.nombre}`, {
      x: mx + 100,
      y: my + (mY - my) / 2,
      size: 20,
      font: f,
    });
    if (c.rot !== null) pg.setRotation(degrees(c.rot));
    if (c.heredado !== undefined) pg.node.delete(PDFName.of("Rotate"));
  }
  const i = CASOS_GEOMETRIA.findIndex((c) => c.heredado !== undefined);
  doc.catalog
    .Pages()
    .set(PDFName.of("Rotate"), PDFNumber.of(CASOS_GEOMETRIA[i].heredado));
  fs.writeFileSync(path.join(SALIDA, "geometria.pdf"), await doc.save());
}

async function largo() {
  const TAMANOS = [
    [595.28, 841.89], // A4
    [841.89, 595.28], // A4 apaisado
    [612, 792], // carta
    [612, 1008], // oficio
  ];
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.TimesRoman);
  for (let n = 1; n <= 300; n++) {
    const [w, h] = TAMANOS[n % 7 === 0 ? n % TAMANOS.length : 0];
    const pg = doc.addPage([w, h]);
    pg.drawText(`Página ${n} de 300`, { x: 72, y: h - 90, size: 18, font: f });
    for (let l = 0; l < 38; l++)
      pg.drawText(
        "Lorem ipsum del expediente técnico: memoria descriptiva, metrados y presupuesto.",
        {
          x: 72,
          y: h - 130 - l * 16,
          size: 11,
          font: f,
          color: rgb(0.2, 0.2, 0.2),
        },
      );
  }
  fs.writeFileSync(path.join(SALIDA, "largo-300.pdf"), await doc.save());
}

async function cifrado() {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 3; n++) {
    const pg = doc.addPage([595.28, 841.89]);
    pg.drawText(`Documento protegido - página ${n}`, {
      x: 72,
      y: 700,
      size: 16,
      font: f,
    });
  }
  doc.encrypt({
    ownerPassword: "propietario",
    userPassword: "",
    permissions: {
      printing: "highResolution",
      modifying: false,
      copying: false,
    },
  });
  fs.writeFileSync(path.join(SALIDA, "cifrado.pdf"), await doc.save());
}

await geometria();
await largo();
await cifrado();
console.log(`Fixtures generados en ${SALIDA}`);
