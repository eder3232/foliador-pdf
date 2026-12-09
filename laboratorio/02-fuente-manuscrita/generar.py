# -*- coding: utf-8 -*-
"""
Laboratorio Foliador PDF - Experimento 02: linea base con FUENTES manuscritas.

Pregunta: ¿una fuente "manuscrita" del sistema (Ink Free, Segoe Print, Segoe Script,
MV Boli), con o sin trucos, basta para simular un folio escrito a mano con lapicero
azul en una pagina escaneada?

Salidas (carpeta salida/):
  hoja.png               rejilla 4x6, folios 127..150, mejor version (fuente + trucos)
  hoja-ingenua.png       misma rejilla, MISMO fondo, fuente tal cual (control negativo)
  detalle.png            4 folios de hoja.png ampliados 3x
  comparacion-fuentes.png  cada fuente: ingenua vs. con trucos (para el informe)
  metricas.txt           IoU entre repeticiones del mismo digito (cuanto "se repite")

Todo es determinista (semilla fija). Resolucion final 300 dpi; la tinta se dibuja
con supersampling 4x y se reduce por promedio de bloques.

Uso:  python generar.py            (fuente principal: Ink Free)
      python generar.py segoepr    (otra fuente para la hoja principal)
"""
import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

# ----------------------------------------------------------------------------
# Parametros globales
# ----------------------------------------------------------------------------
SEMILLA = 20261209
DPI = 300
MM = DPI / 25.4            # 1 mm = 11.81 px a 300 dpi
SS = 4                      # supersampling para la tinta
CELDA_W, CELDA_H = 590, 400  # ~5.0 x 3.4 cm: esquina sup. derecha de una pagina
COLS, FILAS = 4, 6
SEP = 14                    # separacion entre celdas en la rejilla
FOLIO_INICIAL = 127

ALTURA_DIGITO_MM = 7.0      # altura objetivo del digito (6-8 mm)
GROSOR_TRAZO_MM = 0.42      # linea tipica de boligrafo punta media (1.0 mm de bola)
TINTA = np.array([30.0, 45.0, 140.0])  # azul boligrafo

RAIZ = Path(__file__).resolve().parent
SALIDA = RAIZ / "salida"
# (ruta, nombre, ¿su '7' ya trae barra?)  Ink Free ya dibuja el 7 cruzado.
FUENTES = {
    "inkfree": ("C:/Windows/Fonts/Inkfree.ttf", "Ink Free", True),
    "segoepr": ("C:/Windows/Fonts/segoepr.ttf", "Segoe Print", False),
    "segoesc": ("C:/Windows/Fonts/segoesc.ttf", "Segoe Script", False),
    "mvboli": ("C:/Windows/Fonts/mvboli.ttf", "MV Boli", False),
}

# Intensidad de los trucos (la version "con trucos"). Todos en unidades relativas
# a la altura del digito (H) o al grosor de trazo (G), salvo los angulos.
TRUCOS = dict(
    rot_digito_deg=3.5,      # rotacion individual por digito (desv. estandar)
    rot_global_deg=2.5,      # inclinacion de todo el numero
    inclinacion_deg=6.0,     # cizalla (slant) media de la mano, + variacion
    escala=0.06,             # variacion de escala por digito
    aspecto=0.05,            # variacion ancho/alto por digito
    baseline=0.035,          # salto vertical por digito (fraccion de H)
    espaciado=0.06,          # variacion del avance (fraccion de H)
    elastico=0.030,          # amplitud deformacion elastica (fraccion de H)
    elastico_sigma=0.22,     # escala espacial del campo de ruido (fraccion de H)
    presion=0.10,            # variacion de grosor a lo largo del trazo (fraccion de G)
    borde=0.6,               # rugosidad del borde (px de SS)
    densidad=0.10,           # textura de tinta (variacion de opacidad)
    saltos=0.012,            # fraccion aprox. de trazo con salto de tinta
    gotas=1,                 # gotas/acumulaciones de tinta por numero (max)
    uniformar=0.75,          # 0 = grosor propio de la fuente (rotulador), 1 = grosor
                             # constante de boligrafo (offset local de la SDF)
    barra_siete=True,        # 7 "latino" con barra horizontal (truco opcional)
    pos_mm=2.5,              # variacion de la posicion del folio en la pagina
)


def ruido_suave(rng, forma, sigma):
    """Ruido gaussiano filtrado (campo suave) normalizado a desviacion 1."""
    n = ndi.gaussian_filter(rng.standard_normal(forma), sigma, mode="wrap")
    return n / (n.std() + 1e-9)


# ----------------------------------------------------------------------------
# Fondo: papel escaneado con texto impreso tenue
# ----------------------------------------------------------------------------
def fondo_papel(rng):
    """Devuelve float RGB (H,W,3) 0..255 de la esquina sup. derecha de una pagina."""
    h, w = CELDA_H, CELDA_W
    base = np.array([243.0, 240.0, 232.0]) + rng.normal(0, 1.5, 3)
    img = np.ones((h, w, 3)) * base
    # iluminacion irregular del escaner / papel
    img *= (1 + 0.010 * ruido_suave(rng, (h, w), 70))[..., None]
    # fibras del papel (grano medio, muy tenue)
    img *= (1 + 0.006 * ruido_suave(rng, (h, w), 1.2))[..., None]

    # "texto impreso": pseudo-palabras en Times a 11-12 pt (46-50 px a 300 dpi),
    # gris tenue. Se dibuja con una fuente real para que se lea como texto y no
    # como codigo de barras (eso delataba la primera version).
    capa = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(capa)
    serif = ImageFont.truetype("C:/Windows/Fonts/times.ttf", int(rng.integers(44, 50)))
    negrita = ImageFont.truetype("C:/Windows/Fonts/timesbd.ttf", 46)
    silabas = ["de", "la", "el", "en", "que", "con", "ex", "pe", "dien", "te", "res", "o",
               "lu", "ci", "on", "mu", "ni", "pal", "ar", "ti", "cu", "lo", "for", "me",
               "ad", "mi", "nis", "tra", "ti", "vo", "se", "gun", "pro", "ce", "so", "re"]

    def frase(x0, y, x1, font):
        x = x0
        while True:
            pal = "".join(rng.choice(silabas, int(rng.integers(1, 4))))
            if rng.random() < 0.12:
                pal = pal.capitalize()
            if rng.random() < 0.08:
                pal += ","
            ancho = d.textlength(pal + " ", font=font)
            if x + ancho > x1:
                break
            d.text((x, y), pal, fill=255, font=font, anchor="ls")
            x += ancho

    interl = int(rng.integers(50, 58))           # interlineado ~4.5 mm
    borde_texto = int(rng.integers(260, 330))    # margen derecho del texto
    # membrete / encabezado arriba a la izquierda (en algunas paginas)
    if rng.random() < 0.6:
        y = int(rng.integers(60, 110))
        for k in range(int(rng.integers(1, 3))):
            frase(-int(rng.integers(0, 60)), y, int(rng.integers(140, 250)), negrita if k == 0 else serif)
            y += interl - 6
    # cuerpo de texto abajo (empieza fuera de la celda a la izquierda)
    y = int(rng.integers(250, 300))
    while y < h + 30:
        fin = borde_texto - int(rng.integers(0, 30)) if rng.random() < 0.8 else int(rng.integers(60, 240))
        frase(-int(rng.integers(0, 80)), y, fin, serif)
        y += interl
    osc = np.asarray(capa, float) / 255.0
    osc = ndi.gaussian_filter(osc, 0.5)
    gris = np.array([0.48, 0.48, 0.46]) * rng.uniform(0.75, 1.0)  # toner gastado/tenue
    img *= (1 - osc[..., None] * gris)
    return img


def escaneo(img, rng):
    """Efectos de escaner sobre la celda completa (fondo + tinta): MTF, grano, JPEG."""
    img = ndi.gaussian_filter(img, (0.5, 0.5, 0))
    grano = rng.normal(0, 2.2, img.shape[:2])[..., None] + rng.normal(0, 0.8, img.shape)
    img = np.clip(img + grano, 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(img).save(buf, "JPEG", quality=88)
    return np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")).astype(float)


# ----------------------------------------------------------------------------
# Fuente -> mascaras de glifos (a 4x) y campo de distancia con signo (SDF)
# ----------------------------------------------------------------------------
class Glifos:
    """Rasteriza los digitos de una fuente a la altura objetivo (en supersampling)."""

    def __init__(self, ruta, siete_con_barra=False):
        self.siete_con_barra = siete_con_barra
        h_obj = ALTURA_DIGITO_MM * MM * SS
        f = ImageFont.truetype(ruta, 400)
        bb = f.getbbox("0", anchor="ls")
        self.tam = int(round(400 * h_obj / (bb[3] - bb[1])))
        self.font = ImageFont.truetype(ruta, self.tam)
        self.H = h_obj
        bb = self.font.getbbox("0123456789", anchor="ls")
        self.top, self.bottom = bb[1], max(bb[3], 0)
        self.pad = int(0.45 * self.H)
        self.cache = {}

    def avance(self, ch):
        return self.font.getlength(ch)

    def mascara(self, ch):
        """Mascara 0..1, linea base en y=baseline, origen x=pad."""
        w = int(self.font.getlength(ch) * 1.4) + 2 * self.pad
        h = int(self.bottom - self.top) + 2 * self.pad
        im = Image.new("L", (w, h), 0)
        ImageDraw.Draw(im).text((self.pad, self.pad - self.top), ch, fill=255,
                                font=self.font, anchor="ls")
        return np.asarray(im, float) / 255.0, self.pad - self.top

    def sdf(self, ch, barra_siete=False):
        """SDF (px de SS, + dentro) del glifo, grosor de trazo estimado y linea base."""
        clave = (ch, barra_siete)
        if clave in self.cache:
            return self.cache[clave]
        m, base = self.mascara(ch)
        b = m >= 0.5
        sdf = ndi.distance_transform_edt(b) - ndi.distance_transform_edt(~b)
        g = grosor_trazo(sdf)
        if ch == "7" and barra_siete and not self.siete_con_barra:
            sdf = agregar_barra_siete(sdf, b, g)
        self.cache[clave] = (sdf, g, base)
        return self.cache[clave]


def grosor_trazo(sdf):
    """Grosor tipico = 2 * mediana de la distancia en la cresta (eje del trazo)."""
    d = np.clip(sdf, 0, None)
    cresta = (d == ndi.maximum_filter(d, 5)) & (d > 1)
    return 2.0 * float(np.median(d[cresta]))


def uniformar_grosor(sdf, g, k):
    """Reduce la variacion de grosor propia de la fuente (Ink Free imita un rotulador:
    engorda en curvas y finales). Se estima el semiancho local 'lw' (maximo de la
    distancia interior en una vecindad) y se desplaza el contorno g/2 - lw, de modo
    que cada tramo queda con ~el grosor mediano g. k mezcla 0..1."""
    dt = np.clip(sdf, 0, None)
    r = max(1, int(0.8 * g))
    lw = ndi.maximum_filter(dt, size=2 * r + 1)
    lw = ndi.gaussian_filter(lw, 0.3 * g)            # evita escalones en el contorno
    corr = np.where(lw > 0.5, g / 2 - lw, 0.0)
    return sdf + k * corr


def agregar_barra_siete(sdf, b, g):
    """Añade la barra horizontal del '7' a la manera latina (union de SDF)."""
    ys, xs = np.nonzero(b)
    y0, y1 = ys.min(), ys.max()
    yb = int(y0 + 0.55 * (y1 - y0))
    fila = np.nonzero(b[yb])[0]
    if fila.size == 0:
        return sdf
    cx = fila.mean()
    L = 0.42 * (xs.max() - xs.min())
    p0 = np.array([yb + 0.04 * L, cx - L * 0.55])
    p1 = np.array([yb - 0.04 * L, cx + L * 0.45])
    yy, xx = np.mgrid[0:sdf.shape[0], 0:sdf.shape[1]]
    v = p1 - p0
    t = np.clip(((yy - p0[0]) * v[0] + (xx - p0[1]) * v[1]) / (v @ v), 0, 1)
    dist = np.hypot(yy - (p0[0] + t * v[0]), xx - (p0[1] + t * v[1]))
    return np.maximum(sdf, g / 2 - dist)


# ----------------------------------------------------------------------------
# Render de un folio
# ----------------------------------------------------------------------------
def deformar_digito(sdf, centro, ang, esc_x, esc_y, cizalla, campo, rng, T):
    """Afin (rotacion, escala, cizalla) + deformacion elastica de una SDF."""
    h, w = sdf.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    c, s = np.cos(ang), np.sin(ang)
    # A: matriz directa (x,y) -> (x',y'); usamos su inversa para muestrear
    R = np.array([[c, -s], [s, c]])
    Sh = np.array([[1, -np.tan(cizalla)], [0, 1]])   # cizalla: arriba hacia la derecha
    S = np.diag([esc_x, esc_y])
    Ainv = np.linalg.inv(R @ Sh @ S)
    rx, ry = xx - centro[1], yy - centro[0]
    sx = Ainv[0, 0] * rx + Ainv[0, 1] * ry + centro[1]
    sy = Ainv[1, 0] * rx + Ainv[1, 1] * ry + centro[0]
    if campo is not None:
        amp, sig = campo
        sx += amp * ruido_suave(rng, (h, w), sig)
        sy += amp * ruido_suave(rng, (h, w), sig)
    return ndi.map_coordinates(sdf, [sy, sx], order=1, mode="constant", cval=-60.0)


def render_folio(numero, glifos, rng, trucos=None):
    """Devuelve (alpha a 1x, color RGB, posicion (y,x) a 1x) del folio sobre la celda.

    trucos=None -> version ingenua: la fuente tal cual, grosor propio, color plano.
    """
    texto = str(numero)
    H = glifos.H
    # lienzo del numero (SS), amplio para que quepan rotaciones
    LW = int(3.2 * H) + 2 * glifos.pad
    LH = int(1.0 * H) + 2 * glifos.pad
    LW += (-LW) % SS
    LH += (-LH) % SS
    alpha = np.zeros((LH, LW))
    base_y = glifos.pad - glifos.top + (LH - (glifos.bottom - glifos.top) - 2 * glifos.pad) // 2

    if trucos is None:
        im = Image.new("L", (LW, LH), 0)
        ImageDraw.Draw(im).text((glifos.pad, base_y), texto, fill=255,
                                font=glifos.font, anchor="ls")
        alpha = np.asarray(im, float) / 255.0
        color = TINTA.copy()
        pos = (int(13 * MM), int(CELDA_W - 17 * MM))   # centro nominal del folio
    else:
        t = trucos
        G = GROSOR_TRAZO_MM * MM * SS * rng.uniform(0.9, 1.1)  # grosor objetivo de este folio
        incl = np.deg2rad(t["inclinacion_deg"] * rng.uniform(0.6, 1.2))
        ang_g = np.deg2rad(rng.normal(0, t["rot_global_deg"]))
        # avances y posiciones a lo largo de la linea base (antes de rotar)
        avances = [glifos.avance(ch) * 0.93 + rng.normal(0, t["espaciado"] * H) for ch in texto]
        total = sum(avances)
        x = (LW - total) / 2
        cx_n, cy_n = LW / 2, base_y - H / 2
        for ch, av in zip(texto, avances):
            sdf, g0, base = glifos.sdf(ch, t["barra_siete"])
            if t["uniformar"] > 0:
                sdf = uniformar_grosor(sdf, g0, t["uniformar"])
            ang = ang_g + np.deg2rad(rng.normal(0, t["rot_digito_deg"]))
            esc = 1 + rng.normal(0, t["escala"])
            asp = 1 + rng.normal(0, t["aspecto"])
            ciz = incl + np.deg2rad(rng.normal(0, 2.0))
            b = sdf > 0
            ys, xs = np.nonzero(b)
            centro = (ys.mean(), xs.mean())
            d = deformar_digito(sdf, centro, ang, esc * asp, esc / asp, ciz,
                                (t["elastico"] * H, t["elastico_sigma"] * H), rng, t)
            # grosor: llevar el trazo de la fuente al de un boligrafo + "presion" variable
            delta = (G - g0 * esc) / 2
            d = d + delta + t["presion"] * G / 2 * ruido_suave(rng, d.shape, 0.15 * H)
            d = d + t["borde"] * ruido_suave(rng, d.shape, 1.2)
            a = np.clip(d / 2.0 + 0.5, 0, 1)
            # colocacion: punto de origen del glifo rotado alrededor del centro del numero
            dy_base = rng.normal(0, t["baseline"] * H)
            ox, oy = x - cx_n, base_y + dy_base - cy_n
            c_, s_ = np.cos(ang_g), np.sin(ang_g)
            px = cx_n + c_ * ox - s_ * oy
            py = cy_n + s_ * ox + c_ * oy
            x0 = int(round(px - glifos.pad))
            y0 = int(round(py - base))
            pegar_max(alpha, a, y0, x0)
            x += av
        alpha = textura_tinta(alpha, G, rng, t)
        color = TINTA + rng.normal(0, 4, 3)
        pos = (int(13 * MM + rng.normal(0, t["pos_mm"] * MM)),
               int(CELDA_W - 17 * MM + rng.normal(0, t["pos_mm"] * MM)))
    # reducir SS -> 1x por promedio de bloques
    a1 = alpha.reshape(LH // SS, SS, LW // SS, SS).mean(axis=(1, 3))
    return a1, color, pos


def pegar_max(dst, src, y0, x0):
    """Union (maximo) de src dentro de dst en (y0,x0), recortando bordes."""
    h, w = src.shape
    ys, xs = max(0, y0), max(0, x0)
    ye, xe = min(dst.shape[0], y0 + h), min(dst.shape[1], x0 + w)
    if ye <= ys or xe <= xs:
        return
    dst[ys:ye, xs:xe] = np.maximum(dst[ys:ye, xs:xe], src[ys - y0:ye - y0, xs - x0:xe - x0])


def textura_tinta(alpha, G, rng, t):
    """Textura de boligrafo: densidad irregular, saltos de tinta y gotas."""
    sh = alpha.shape
    dens = 1 - t["densidad"] * np.abs(ruido_suave(rng, sh, 2.0)) \
             - 0.5 * t["densidad"] * np.abs(ruido_suave(rng, sh, 12.0))
    # saltos: manchas alargadas donde la bola no deposita tinta
    sk = ndi.gaussian_filter(rng.standard_normal(sh), (G * 0.25, G * 0.25))
    sk /= sk.std() + 1e-9
    umbral = np.quantile(sk[alpha > 0.5], 1 - t["saltos"]) if (alpha > 0.5).any() else 9
    salto = np.clip((sk - umbral) / 0.4, 0, 1)
    dens = dens * (1 - 0.65 * salto)
    out = alpha * np.clip(dens, 0, 1) * rng.uniform(0.86, 1.0)  # presion general del folio
    # gotas: acumulacion en algun extremo de trazo (donde hay poca tinta alrededor)
    for _ in range(int(rng.integers(0, t["gotas"] + 1))):
        cresta = alpha > 0.95
        vecindad = ndi.uniform_filter(alpha, int(G * 3))
        cand = np.argwhere(cresta & (vecindad < np.quantile(vecindad[cresta], 0.04)))
        if len(cand) == 0:
            break
        cy, cx = cand[rng.integers(len(cand))]
        r = G * rng.uniform(0.55, 0.75)
        yy, xx = np.ogrid[0:sh[0], 0:sh[1]]
        gota = np.clip((r - np.hypot(yy - cy, xx - cx)) / 2 + 0.5, 0, 1)
        out = np.maximum(out, gota)
    return out


def componer(fondo, a1, color, pos):
    """Mezcla multiplicativa de la tinta sobre el fondo (la tinta filtra la luz)."""
    img = fondo.copy()
    h, w = a1.shape
    ys_, xs_ = np.nonzero(a1 > 0.2)          # centrar el folio por su tinta, no por el lienzo
    cy, cx = (ys_.min() + ys_.max()) // 2, (xs_.min() + xs_.max()) // 2
    y0, x0 = pos[0] - cy, pos[1] - cx
    ys, xs = max(0, y0), max(0, x0)
    ye, xe = min(img.shape[0], y0 + h), min(img.shape[1], x0 + w)
    a = a1[ys - y0:ye - y0, xs - x0:xe - x0][..., None]
    trans = color / 255.0
    img[ys:ye, xs:xe] *= (1 - a * (1 - trans))
    return img


# ----------------------------------------------------------------------------
# Hojas y figuras
# ----------------------------------------------------------------------------
def celdas(glifos, trucos):
    """Genera las 24 celdas. El fondo usa su propio generador -> identico en ambas hojas."""
    rng_fondo = np.random.default_rng(SEMILLA)
    rng_tinta = np.random.default_rng(SEMILLA + 1)
    rng_scan = np.random.default_rng(SEMILLA + 2)
    res, alphas, posiciones = [], [], []
    for i in range(COLS * FILAS):
        n = FOLIO_INICIAL + i
        fondo = fondo_papel(rng_fondo)
        a1, color, pos = render_folio(n, glifos, rng_tinta, trucos)
        res.append(escaneo(componer(fondo, a1, color, pos), rng_scan))
        alphas.append(a1)
        posiciones.append(pos)
    return res, alphas, posiciones


def rejilla(imgs):
    W = COLS * CELDA_W + (COLS + 1) * SEP
    H = FILAS * CELDA_H + (FILAS + 1) * SEP
    hoja = np.full((H, W, 3), 120.0)
    for i, im in enumerate(imgs):
        f, c = divmod(i, COLS)
        y, x = SEP + f * (CELDA_H + SEP), SEP + c * (CELDA_W + SEP)
        hoja[y:y + CELDA_H, x:x + CELDA_W] = im
    return Image.fromarray(np.clip(hoja, 0, 255).astype(np.uint8))


def recorte(im, pos, h=200, w=300):
    """Recorte de la celda centrado en el folio (acotado a la celda)."""
    y0 = int(np.clip(pos[0] - h // 2, 0, CELDA_H - h))
    x0 = int(np.clip(pos[1] - w // 2, 0, CELDA_W - w))
    return im[y0:y0 + h, x0:x0 + w]


def detalle(imgs, posiciones, indices, factor=3):
    """Recorta la zona del folio de varias celdas y la amplia (vecino mas cercano)."""
    rec = []
    for i in indices:
        im = recorte(imgs[i], posiciones[i])
        rec.append(np.repeat(np.repeat(im, factor, 0), factor, 1))
    h, w = rec[0].shape[:2]
    out = np.full((2 * h + 3 * SEP, 2 * w + 3 * SEP, 3), 120.0)
    for k, r in enumerate(rec):
        f, c = divmod(k, 2)
        out[SEP + f * (h + SEP):SEP + f * (h + SEP) + h, SEP + c * (w + SEP):SEP + c * (w + SEP) + w] = r
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def comparacion_fuentes():
    """Por fuente: ingenua 127 | con trucos 127, 128, 137, 147 (mismo fondo por columna)."""
    numeros = [127, 127, 128, 137, 147]
    filas = []
    etiqueta_font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 22)
    for clave, (ruta, nombre, barra) in FUENTES.items():
        gl = Glifos(ruta, barra)
        rng_f = np.random.default_rng(SEMILLA + 10)
        rng_t = np.random.default_rng(SEMILLA + 11)
        rng_s = np.random.default_rng(SEMILLA + 12)
        fila = []
        for k, n in enumerate(numeros):
            fondo = fondo_papel(rng_f)
            a1, col, pos = render_folio(n, gl, rng_t, None if k == 0 else TRUCOS)
            im = escaneo(componer(fondo, a1, col, pos), rng_s)
            fila.append(recorte(im, pos))
        tira = np.concatenate([np.pad(f, ((4, 4), (4, 4), (0, 0)), constant_values=120) for f in fila], 1)
        cab = Image.new("RGB", (tira.shape[1], 30), (255, 255, 255))
        ImageDraw.Draw(cab).text((8, 3), f"{nombre}:  ingenua | con trucos x4", fill=(0, 0, 0),
                                 font=etiqueta_font)
        filas.append(np.concatenate([np.asarray(cab, float), tira], 0))
    return Image.fromarray(np.clip(np.concatenate(filas, 0), 0, 255).astype(np.uint8))


def iou_repeticiones(alphas, posicion=0):
    """IoU medio entre todas las parejas del digito en 'posicion' (centenas = '1').

    Se alinean por centroide. 1.0 = glifo identico (sello); cuanto mas bajo, mas
    variacion entre repeticiones. Da una medida objetiva de "se ve el mismo glifo".
    """
    recortes = []
    for a in alphas:
        b = a > 0.35
        lab, n = ndi.label(b)
        if n == 0:
            continue
        objs = ndi.find_objects(lab)
        # componentes ordenados de izquierda a derecha; el primero es el digito de centenas
        objs = sorted([(o[1].start, o) for o in objs if (o[0].stop - o[0].start) > 20])
        sl = objs[posicion][1]
        m = b[sl]
        cy, cx = ndi.center_of_mass(m)
        canvas = np.zeros((160, 160), bool)
        y0, x0 = int(80 - cy), int(80 - cx)
        canvas[y0:y0 + m.shape[0], x0:x0 + m.shape[1]] = m
        recortes.append(canvas)
    vals = []
    for i in range(len(recortes)):
        for j in range(i + 1, len(recortes)):
            inter = (recortes[i] & recortes[j]).sum()
            uni = (recortes[i] | recortes[j]).sum()
            vals.append(inter / uni)
    return float(np.mean(vals))


def main():
    clave = sys.argv[1] if len(sys.argv) > 1 else "inkfree"
    SALIDA.mkdir(exist_ok=True)
    gl = Glifos(FUENTES[clave][0], FUENTES[clave][2])

    con, a_con, p_con = celdas(gl, TRUCOS)
    sin, a_sin, _ = celdas(gl, None)
    rejilla(con).save(SALIDA / "hoja.png", optimize=True)
    rejilla(sin).save(SALIDA / "hoja-ingenua.png", optimize=True)
    detalle(con, p_con, [0, 5, 10, 22]).save(SALIDA / "detalle.png", optimize=True)
    comparacion_fuentes().save(SALIDA / "comparacion-fuentes.png", optimize=True)

    lineas = [f"fuente principal: {FUENTES[clave][1]} (tam {gl.tam} px a 4x)",
              f"IoU medio del '1' de centenas entre los 24 folios:",
              f"  ingenua    = {iou_repeticiones(a_sin):.3f}",
              f"  con trucos = {iou_repeticiones(a_con):.3f}"]
    (SALIDA / "metricas.txt").write_text("\n".join(lineas) + "\n", encoding="utf-8")
    print("\n".join(lineas))


if __name__ == "__main__":
    main()
