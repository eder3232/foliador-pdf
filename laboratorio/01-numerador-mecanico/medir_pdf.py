# -*- coding: utf-8 -*-
"""
Mide cuanto pesa llevar el sello simulado a un PDF real.

Genera salida/prueba-500.pdf: 500 paginas A4 en blanco, cada una con SU folio
(000001..000500) como imagen raster unica a 300 dpi:
  - imagen base 8x8 px del color de tinta (~40 bytes) + /SMask propia por pagina
  - /SMask por pagina: densidad de tinta en escala de grises (8 bit, Flate + predictor PNG)
  - ExtGState /BM /Multiply  -> la tinta "transparenta" lo de abajo (texto, lineas)
Ademas compara variantes de compresion (8 bit, 4 bit, JPEG) sobre la misma muestra.

Uso:  python medir_pdf.py [n_paginas]
"""
import io
import math
import sys
import time
import zlib

import numpy as np
from PIL import Image

import generar as g

PT = 72 / 300  # puntos por pixel a 300 dpi


def alfa_desde_densidad(d, tinta="violeta"):
    """Convierte densidad (Beer-Lambert) a alfa para pintar color plano con Multiply:
    paper*(1-a+a*C) == paper*T^d  en luminancia  ->  a = (1-T^d)/(1-T)."""
    d = 1.15 * np.tanh(d / 1.15)
    T = np.array(g.TINTAS[tinta], np.float32) / 255
    tl = float((0.3 * T[0] + 0.59 * T[1] + 0.11 * T[2]))
    a = (1 - tl ** d) / (1 - tl)
    return np.clip(a, 0, 1)


def recortar(a, umbral=1 / 255):
    ys, xs = np.nonzero(a > umbral)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return a[y0:y1, x0:x1], y0, x0


def flate_png_up(arr_u8):
    """Flate con predictor PNG 'Up' (filtro 2) en cada fila -> /Predictor 15."""
    h, w = arr_u8.shape
    prev = np.zeros(w, np.uint8)
    out = bytearray()
    for row in arr_u8:
        out.append(2)
        out += ((row.astype(np.int16) - prev) % 256).astype(np.uint8).tobytes()
        prev = row
    return zlib.compress(bytes(out), 9)


def empaquetar_4bit(arr_u8):
    q = (arr_u8 >> 4).astype(np.uint8)
    h, w = q.shape
    if w % 2:
        q = np.pad(q, ((0, 0), (0, 1)))
    return ((q[:, 0::2] << 4) | q[:, 1::2]).astype(np.uint8)


class PDF:
    def __init__(self):
        self.objs = []

    def add(self, body):
        self.objs.append(body)
        return len(self.objs)

    def stream(self, dic, data):
        return self.add(dic.encode() + b"\nstream\n" + data + b"\nendstream")

    def guardar(self, ruta, raiz):
        out = bytearray(b"%PDF-1.5\n%\xe2\xe3\xcf\xd3\n")
        offs = []
        for i, o in enumerate(self.objs, 1):
            offs.append(len(out))
            out += f"{i} 0 obj\n".encode() + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
        xref = len(out)
        out += f"xref\n0 {len(self.objs) + 1}\n0000000000 65535 f \n".encode()
        for o in offs:
            out += f"{o:010d} 00000 n \n".encode()
        out += f"trailer\n<< /Size {len(self.objs) + 1} /Root {raiz} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
        with open(ruta, "wb") as f:
            f.write(out)
        return len(out)


def main(n=500):
    g.PRIMER_FOLIO = 1
    maq = g.Maquina()
    imps = g.simular_documento(n)
    pdf = PDF()
    # reservamos 1=catalogo, 2=paginas
    pdf.add("")
    pdf.add("")
    color = np.array(g.TINTAS["violeta"], np.uint8)
    gs = pdf.add("<< /Type /ExtGState /BM /Multiply >>")
    kids = []
    stats = dict(b8=0, b4=0, jpg=0, png=0, px=0)
    t0 = time.time()
    for imp in imps:
        d1, oy, ox = g.sello_1x(imp, maq, g.CFG)
        # sangrado como en celda()
        from scipy import ndimage
        d1 = ndimage.gaussian_filter(d1, 0.35 + 0.35 * imp["sobretinta"])
        a, y0, x0 = recortar(alfa_desde_densidad(d1))
        a8 = np.round(a * 255).astype(np.uint8)
        h, w = a8.shape
        data8 = flate_png_up(a8)
        stats["b8"] += len(data8)
        stats["b4"] += len(zlib.compress(empaquetar_4bit(a8).tobytes(), 9))
        bio = io.BytesIO()
        Image.fromarray(a8).save(bio, "JPEG", quality=75)
        stats["jpg"] += bio.tell()
        bio = io.BytesIO()
        Image.fromarray(a8).save(bio, "PNG", optimize=True)
        stats["png"] += bio.tell()
        stats["px"] += h * w
        sm = pdf.stream("<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray "
                        "/BitsPerComponent 8 /Filter /FlateDecode "
                        "/DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns %d >> /Length %d >>"
                        % (w, h, w, len(data8)), data8)
        # el XObject de la pagina: color compartido + SMask propia
        im = pdf.add("<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB "
                     "/BitsPerComponent 8 /Filter /FlateDecode /SMask %d 0 R /Length %d >>\nstream\n"
                     % (sm, len(zlib.compress(np.tile(color, 64).tobytes(), 9))))
        # (PDF permite SMask de distinta resolucion que la imagen base)
        pdf.objs[im - 1] = pdf.objs[im - 1].encode() + zlib.compress(np.tile(color, 64).tobytes(), 9) + b"\nendstream"
        # posicion: la celda de 590x400 es la esquina sup. derecha de una A4
        W_pt, H_pt = 595.28, 841.89
        x_pt = W_pt - g.CELDA_W * PT + (ox + x0) * PT
        y_pt = H_pt - (oy + y0 + h) * PT
        cs = (f"q /G0 gs BT /F1 9 Tf 60 780 Td (Documento de prueba - pagina {imp['folio']}) Tj ET "
              f"{w * PT:.3f} 0 0 {h * PT:.3f} {x_pt:.3f} {y_pt:.3f} cm /S0 Do Q").encode()
        c = pdf.stream("<< /Length %d >>" % len(cs), cs)
        kids.append(pdf.add(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents {c} 0 R "
                            f"/Resources << /XObject << /S0 {im} 0 R >> /ExtGState << /G0 {gs} 0 R >> "
                            f"/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>"))
    t = time.time() - t0
    pdf.objs[1] = f"<< /Type /Pages /Kids [{' '.join(f'{k} 0 R' for k in kids)}] /Count {len(kids)} >>"
    pdf.objs[0] = "<< /Type /Catalog /Pages 2 0 R >>"
    tam = pdf.guardar(f"{g.SALIDA}/prueba-{n}.pdf", 1)
    print(f"paginas={n}  tiempo={t:.1f}s ({t / n * 1000:.0f} ms/sello)")
    print(f"PDF total = {tam / 1024:.0f} KB  ({tam / n / 1024:.2f} KB/pagina, incluye estructura)")
    for k in ("b8", "b4", "jpg", "png"):
        print(f"  mascara {k:4s}: {stats[k] / n / 1024:.2f} KB/sello")
    print(f"  pixeles medios por sello: {stats['px'] / n:.0f}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 500)
