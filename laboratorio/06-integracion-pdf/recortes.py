"""
Complemento de 05-validacion-visual.mjs:
 - renderiza 05_costuras.pdf tambien con PDFium (pypdfium2) para comparar con pdf.js
 - recorta la esquina superior derecha (zona del folio) de los renders de pdf.js de las
   muestras de 03/04 y arma salida/05_recortes_folio.png
 - arma salida/05_costuras_comparacion.png (pdf.js arriba, PDFium abajo)
"""
import glob
import os

import pypdfium2 as pdfium
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.abspath(__file__))
SAL = os.path.join(BASE, "salida")

# --- costuras: pdf.js vs PDFium, a escala 3 ---
js = Image.open(os.path.join(SAL, "render_05_costuras_pdfjs_p1.png")).convert("RGB")
pdf = pdfium.PdfDocument(os.path.join(SAL, "05_costuras.pdf"))
pd = pdf[0].render(scale=3).to_pil().convert("RGB")
pd.save(os.path.join(SAL, "render_05_costuras_pdfium_p1.png"))
# 8 filas (y base = 740 - i*92 pt); recorte x 180..420 pt (cruza blanco -> amarillo en x=300)
E = 3
H = 842
filas = []
for i in range(8):
    y = 740 - i * 92
    caja = (180 * E, int((H - (y + 38)) * E), 420 * E, int((H - (y - 22)) * E))
    fa, fb = js.crop(caja), pd.crop(caja)
    fila = Image.new("RGB", (fa.width * 2 + 10, fa.height), "white")
    fila.paste(fa, (0, 0)); fila.paste(fb, (fa.width + 10, 0))
    filas.append(fila)
comp = Image.new("RGB", (filas[0].width, sum(f.height for f in filas) + 30), (200, 200, 200))
d = ImageDraw.Draw(comp)
d.text((5, 8), "izquierda: pdf.js (Chrome headless)        derecha: PDFium (pypdfium2, motor del visor de Chrome)   escala 3x", fill="black")
y = 30
for f in filas:
    comp.paste(f, (0, y)); y += f.height
comp.save(os.path.join(SAL, "05_costuras_comparacion.png"))
print("ok 05_costuras_comparacion.png", comp.size)

# --- recortes de la esquina del folio (escala 4) ---
recs = []
for f in sorted(glob.glob(os.path.join(SAL, "render_05_*_3p_p1.png"))):
    im = Image.open(f).convert("RGB")
    w, h = im.size
    c = im.crop((w - int(260 * 4), 0, w, int(110 * 4)))
    c.thumbnail((700, 400))
    lienzo = Image.new("RGB", (c.width, c.height + 22), "white")
    lienzo.paste(c, (0, 22))
    ImageDraw.Draw(lienzo).text((4, 4), os.path.basename(f).replace("render_05_", "").replace("_p1.png", ""), fill="red")
    recs.append(lienzo)
if recs:
    W = max(r.width for r in recs)
    mont = Image.new("RGB", (W, sum(r.height + 6 for r in recs)), (220, 220, 220))
    y = 0
    for r in recs:
        mont.paste(r, (0, y)); y += r.height + 6
    mont.save(os.path.join(SAL, "05_recortes_folio.png"))
    print("ok 05_recortes_folio.png", mont.size, len(recs), "recortes")
