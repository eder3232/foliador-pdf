"""
Experimento 06 - generador de activos raster (PIL + numpy, sin instalar nada).

Genera:
  assets/digitos/d{0-9}_v{0-3}.png  -> 40 PNG RGBA ~50x70 px (300 dpi = 4.2 x 5.9 mm)
                                        digito de sello numerador con textura de tinta
  assets/marco_sello.png             -> "textura de tinta": marco del sello con la
                                        palabra FOLIO, RGBA 260x110 px, reutilizable
  assets/por_pagina/folio_NNNN.png   -> 500 PNG RGBA 600x250 px, uno UNICO por pagina
                                        (marco + 4 digitos + ruido distinto)  [estrategia R2]
  assets/por_pagina_jpg/folio_NNNN.jpg -> el mismo sello aplanado sobre blanco, JPEG q80  [R3]
  entrada/scans/scan_NN.jpg          -> 10 paginas "escaneadas" A4 a 150 dpi en gris (JPEG)

Uso:  python gen_assets.py [n_paginas]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = os.path.dirname(os.path.abspath(__file__))
N_PAG = int(sys.argv[1]) if len(sys.argv) > 1 else 500
rng = np.random.default_rng(1234)

# Tinta de tampon violeta/azul tipica de numerador (RGB)
TINTA = (52, 48, 140)


def fuente(tam):
    for nombre in ("consolab.ttf", "courbd.ttf", "arialbd.ttf"):
        try:
            return ImageFont.truetype(os.path.join("C:/Windows/Fonts", nombre), tam)
        except OSError:
            pass
    return ImageFont.load_default()


def textura(h, w, escala=1.0):
    """Mapa 0..1 de densidad de tinta: ruido multiescala + poros blancos."""
    t = rng.random((h, w))
    img = Image.fromarray((t * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8 * escala))
    fino = np.asarray(img, dtype=np.float32) / 255.0
    grueso = rng.random((max(2, h // 8), max(2, w // 8)))
    grueso = np.asarray(
        Image.fromarray((grueso * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), dtype=np.float32
    ) / 255.0
    dens = 0.55 + 0.6 * (fino - 0.5) + 0.5 * (grueso - 0.5)
    poros = rng.random((h, w)) < 0.04
    dens[poros] *= 0.2
    return np.clip(dens, 0, 1)


def rgba_desde_mascara(mascara, tinta=TINTA):
    """mascara float 0..1 -> RGBA con color plano y alfa = mascara."""
    h, w = mascara.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = tinta
    out[..., 3] = (np.clip(mascara, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def digito(d, variante, w=50, h=70):
    lienzo = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(lienzo)
    f = fuente(64)
    bbox = dr.textbbox((0, 0), str(d), font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    dx = (w - tw) / 2 - bbox[0] + rng.uniform(-1.5, 1.5)
    dy = (h - th) / 2 - bbox[1] + rng.uniform(-1.5, 1.5)
    dr.text((dx, dy), str(d), fill=255, font=f)
    # bordes ligeramente "corridos" (tinta que se expande)
    lienzo = lienzo.filter(ImageFilter.GaussianBlur(0.6))
    m = np.asarray(lienzo, dtype=np.float32) / 255.0
    m = m * textura(h, w) * rng.uniform(0.85, 1.0)
    return rgba_desde_mascara(m)


def marco(w=260, h=110):
    lienzo = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(lienzo)
    dr.rounded_rectangle((3, 3, w - 4, h - 4), radius=10, outline=255, width=5)
    dr.text((14, 8), "FOLIO", fill=255, font=fuente(26))
    lienzo = lienzo.filter(ImageFilter.GaussianBlur(0.7))
    m = np.asarray(lienzo, dtype=np.float32) / 255.0 * textura(h, w)
    return rgba_desde_mascara(m)


def folio_unico(n, w=600, h=250):
    """Sello completo distinto por pagina (estrategia R2)."""
    lienzo = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(lienzo)
    dr.rounded_rectangle((6, 6, w - 8, h - 8), radius=22, outline=255, width=10)
    dr.text((30, 18), "FOLIO", fill=255, font=fuente(54))
    texto = f"{n:04d}"
    f = fuente(150)
    x = 70
    for ch in texto:
        dr.text((x + rng.uniform(-3, 3), 75 + rng.uniform(-4, 4)), ch, fill=255, font=f)
        x += 120
    lienzo = lienzo.filter(ImageFilter.GaussianBlur(1.0))
    m = np.asarray(lienzo, dtype=np.float32) / 255.0 * textura(h, w, 2.0)
    # angulo leve, como un sello real
    return rgba_desde_mascara(m).rotate(rng.uniform(-2.5, 2.5), resample=Image.BICUBIC)


def scan(i, w=1240, h=1754):
    """Pagina A4 'escaneada' a 150 dpi: papel gris claro + lineas de texto + ruido."""
    img = Image.new("L", (w, h), 238)
    dr = ImageDraw.Draw(img)
    f = fuente(22)
    y = 120
    while y < h - 150:
        largo = int(rng.uniform(40, 95))
        dr.text((110, y), ("Lorem ipsum dolor sit amet consectetur " * 3)[:largo], fill=40, font=f)
        y += 34
    a = np.asarray(img, dtype=np.float32)
    a += rng.normal(0, 4, a.shape)  # ruido de sensor moderado
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))
    img = img.rotate(rng.uniform(-0.6, 0.6), fillcolor=238)
    return img


def main():
    d_dig = os.path.join(BASE, "assets", "digitos")
    d_pag = os.path.join(BASE, "assets", "por_pagina")
    d_scan = os.path.join(BASE, "entrada", "scans")
    for d in (d_dig, d_pag, d_scan):
        os.makedirs(d, exist_ok=True)

    for d in range(10):
        for v in range(4):
            digito(d, v).save(os.path.join(d_dig, f"d{d}_v{v}.png"), optimize=True)
    marco().save(os.path.join(BASE, "assets", "marco_sello.png"), optimize=True)

    d_jpg = os.path.join(BASE, "assets", "por_pagina_jpg")
    os.makedirs(d_jpg, exist_ok=True)
    for n in range(1, N_PAG + 1):
        im = folio_unico(n)
        im.save(os.path.join(d_pag, f"folio_{n:04d}.png"), optimize=True)
        # variante R3: mismo sello aplanado sobre BLANCO, JPEG sin alfa (para usar con Multiply)
        blanco = Image.new("RGBA", im.size, (255, 255, 255, 255))
        blanco.alpha_composite(im)
        blanco.convert("RGB").save(os.path.join(d_jpg, f"folio_{n:04d}.jpg"), quality=80)

    for i in range(10):
        scan(i).save(os.path.join(d_scan, f"scan_{i:02d}.jpg"), quality=70)

    def total(d):
        return sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))

    print(f"digitos: 40 PNG, {total(d_dig)/1024:.1f} KiB en total")
    print(f"marco_sello.png: {os.path.getsize(os.path.join(BASE, 'assets', 'marco_sello.png'))/1024:.1f} KiB")
    print(f"por_pagina: {N_PAG} PNG, {total(d_pag)/1024/1024:.2f} MiB en total")
    print(f"por_pagina_jpg: {N_PAG} JPEG q80, {total(d_jpg)/1024/1024:.2f} MiB en total")
    print(f"scans: 10 JPEG, {total(d_scan)/1024:.0f} KiB en total")


if __name__ == "__main__":
    main()
