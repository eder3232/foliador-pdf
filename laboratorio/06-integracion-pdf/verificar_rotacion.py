"""
Verificacion por pixeles del experimento 06 (rotacion / CropBox).
Para cada pagina de salida/06_rotaciones_estampado.pdf compara DOS renderizadores:
  - pdf.js  (PNG ya generados por Chrome headless: salida/render_06_pdfjs_pN.png)
  - PDFium  (pypdfium2, el motor del visor de PDF de Chrome), render aqui mismo
y comprueba que el folio AZUL (metodo correcto) cae en la esquina superior derecha visible
y que se lee derecho (es mas ancho que alto). Tambien reporta donde cae el ROJO (ingenuo).
Genera salida/06_rotaciones_montaje.png.
Uso: python verificar_rotacion.py <n_paginas> '<json nombres>'
"""
import json
import os
import sys

import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.abspath(__file__))
SAL = os.path.join(BASE, "salida")
n = int(sys.argv[1])
nombres = json.loads(sys.argv[2])


def caja(a, cond):
    # bbox robusto (percentiles 2-98): pdf.js deja franjas de color en el antialias del
    # texto negro que si no se filtran parecen pixeles "azules" sueltos
    ys, xs = np.nonzero(cond)
    if len(xs) < 20:
        return None
    return (int(np.percentile(xs, 2)), int(np.percentile(ys, 2)), int(np.percentile(xs, 98)), int(np.percentile(ys, 98)))


def analizar(img):
    a = np.asarray(img.convert("RGB")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    azul = caja(a, (b > 200) & (r < 60) & (g < 60))
    rojo = caja(a, (r > 200) & (g < 60) & (b < 60))
    h, w = a.shape[:2]
    ok = False
    if azul:
        x0, y0, x1, y1 = azul
        # esquina sup-der: a menos de 40 px del borde derecho y del borde superior, y horizontal
        ok = (w - x1) < 40 and y0 < 40 and (x1 - x0) > (y1 - y0)
    def zona(c):
        if not c:
            return "no visible"
        cx, cy = (c[0] + c[2]) / 2 / w, (c[1] + c[3]) / 2 / h
        if c[2] - c[0] < 3 or c[3] - c[1] < 3:
            return "tapado/no visible"
        return ("arriba" if cy < 0.33 else "abajo" if cy > 0.66 else "centro") + "-" + (
            "izq" if cx < 0.33 else "der" if cx > 0.66 else "centro") + (" (vertical)" if c[3] - c[1] > c[2] - c[0] else "")
    return ok, zona(azul), zona(rojo), (w, h)


pdf = pdfium.PdfDocument(os.path.join(SAL, "06_rotaciones_estampado.pdf"))
miniaturas = []
print(f"{'caso':28s} {'pdf.js azul':12s} {'PDFium azul':12s} {'rojo (ingenuo) en pdf.js'}")
todo_ok = True
for i in range(n):
    im_js = Image.open(os.path.join(SAL, f"render_06_pdfjs_p{i + 1}.png"))
    im_pd = pdf[i].render(scale=1).to_pil()
    ok_js, az_js, ro_js, tam_js = analizar(im_js)
    ok_pd, az_pd, ro_pd, tam_pd = analizar(im_pd)
    todo_ok &= ok_js and ok_pd
    print(f"{nombres[i]:28s} {'OK' if ok_js else 'FALLA':12s} {'OK' if ok_pd else 'FALLA':12s} {ro_js}   [tam js {tam_js} pdfium {tam_pd}]")
    t = im_js.convert("RGB").copy()
    t.thumbnail((260, 260))
    lienzo = Image.new("RGB", (270, 290), "white")
    lienzo.paste(t, (5, 25))
    ImageDraw.Draw(lienzo).text((5, 5), f"{i + 1}. {nombres[i]}", fill="black")
    miniaturas.append(lienzo)

cols = 4
filas = (len(miniaturas) + cols - 1) // cols
mont = Image.new("RGB", (cols * 270, filas * 290), (235, 235, 235))
for k, m in enumerate(miniaturas):
    mont.paste(m, ((k % cols) * 270, (k // cols) * 290))
mont.save(os.path.join(SAL, "06_rotaciones_montaje.png"))
print("TODOS OK (azul en esquina sup-der en pdf.js y PDFium)" if todo_ok else "HAY FALLAS")
