# -*- coding: utf-8 -*-
"""
Experimento 01 - Simulacion de sello de numerador (foliador) MECANICO.

Genera:
  salida/hoja.png         24 folios consecutivos (000127..000150) sobre papel escaneado
  salida/hoja-blanco.png  los mismos 24 sellos sobre PDF "nacido digital" (blanco limpio)
  salida/hoja-azul.png    (extra) igual que hoja.png pero con tinta azul de sello
  salida/detalle.png      4 folios ampliados ~3x
  salida/parametros.json  parametros por impresion (tinta, presion, posicion...)

Uso:  python generar.py            (determinista: SEED fijo)

Modelo fisico (resumen):
  maquina (fijo)  -> desalineacion por rueda, asiento por digito, desgaste por glifo,
                     textura fija de la goma
  documento       -> deriva de posicion/rotacion (AR(1)), ciclo de tinta con re-entintado
  impresion       -> presion con gradiente, ruido de cobertura multi-escala, huecos,
                     doble golpe / arrastre ocasional, jitter pequeno por rueda
  papel           -> mezcla multiplicativa (Beer-Lambert) + absorcion correlacionada
                     con la fibra del papel + "escaneo" (desenfoque + ruido de sensor)
"""
import json
import math
import os
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

# ---------------------------------------------------------------------------
# Configuracion global
# ---------------------------------------------------------------------------
SEED = 127                     # misma semilla -> mismo resultado, bit a bit
DPI = 300
MM = DPI / 25.4                # px por mm a 300 dpi (11.81)
SS = 4                         # supersampling del sello
AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "salida")

# Interruptores de cada efecto (para estudiar su aporte por separado)
CFG = dict(
    desalineacion=True,   # 2. offset/rotacion por rueda (fijo por maquina + jitter)
    cobertura=True,       # 3. ruido multi-escala, huecos, grano
    presion=True,         # 4. gradiente de presion por impresion
    bordes=True,          # 5. acumulacion de tinta en el contorno
    agotamiento=True,     # 6. tinta decreciente + re-entintado cada N (8-15)
    desgaste=True,        # 7. muescas/zonas gastadas fijas por glifo
    doble=True,           # 8. doble golpe / arrastre ocasional
    deriva=True,          # 9. deriva suave de posicion + rotacion
    multiplicativo=True,  # 10. mezcla Beer-Lambert con el papel
    marco=False,          # opcional: borde de la base del numerador
    prefijo_no=False,     # opcional: "N°" fijo (apagado: regla "solo numeros")
)

# Color de la tinta a densidad 1 sobre blanco (RGB). La transmitancia es C/255.
TINTAS = {
    "violeta": (104, 58, 160),
    "azul": (40, 78, 172),
    "negro": (52, 52, 58),
}

# Geometria del numerador (tipo de ruedas condensado)
ALTO_MM = 4.4        # alto del digito
PASO_MM = 2.85       # paso entre ruedas (ancho de celda de la rueda)
ANCHO_G = 0.50       # ancho del glifo / alto (condensado)
TRAZO = 0.135        # grosor del trazo / alto  (~0.6 mm)
N_RUEDAS = 6

CELDA_W, CELDA_H = 590, 400          # 5.0 x 3.4 cm a 300 dpi
PRIMER_FOLIO, N_PAGINAS = 127, 24


def rng(*tags):
    """Generador determinista derivado de SEED + etiquetas (estable entre ejecuciones)."""
    ints = [SEED] + [zlib.crc32(str(t).encode("utf-8")) for t in tags]
    return np.random.default_rng(ints)


# ---------------------------------------------------------------------------
# Ruido propio (value noise multi-octava, sin dependencias externas)
# ---------------------------------------------------------------------------
def value_noise(shape, celda_px, r, octavas=3, persistencia=0.5):
    """Value noise fractal: rejilla aleatoria interpolada con B-spline cubico.
    Devuelve un campo normalizado (media 0, desviacion 1)."""
    H, W = shape
    out = np.zeros(shape, np.float32)
    amp, c = 1.0, float(celda_px)
    for _ in range(octavas):
        c_eff = max(c, 1.0)
        gh = int(math.ceil(H / c_eff)) + 4
        gw = int(math.ceil(W / c_eff)) + 4
        g = r.random((gh, gw)).astype(np.float32)
        up = ndimage.zoom(g, c_eff, order=3, prefilter=False)
        oy = int(r.integers(0, max(1, up.shape[0] - H)))
        ox = int(r.integers(0, max(1, up.shape[1] - W)))
        out += amp * up[oy:oy + H, ox:ox + W]
        amp *= persistencia
        c /= 2.0
    out -= out.mean()
    out /= out.std() + 1e-6
    return out


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------
# 1. Glifos propios: trazos de linea central (unidades: alto = 1, y hacia abajo)
# ---------------------------------------------------------------------------
def _arco(cx, cy, rx, ry, a0, a1):
    n = max(10, int(abs(a1 - a0) / 5))
    t = np.radians(np.linspace(a0, a1, n))
    return list(zip(cx + rx * np.cos(t), cy + ry * np.sin(t)))


def trazos(ch):
    """Devuelve lista de polilineas (lineas centrales) del glifo.
    Estilo de rueda de numerador: grotesca condensada, trazo uniforme,
    ceros ovalados tipo 'superelipse', 4 cerrado, 1 sin base."""
    w = ANCHO_G
    a = TRAZO / 2
    x0, x1, y0, y1 = a, w - a, a, 1 - a
    cx, rx = w / 2, (x1 - x0) / 2
    if ch == "0":
        t = np.radians(np.linspace(0, 360, 90))
        c, s = np.cos(t), np.sin(t)
        n = 2.7  # superelipse -> rectangulo redondeado (tipico de ruedas)
        xs = cx + rx * np.sign(c) * np.abs(c) ** (2 / n)
        ys = 0.5 + (y1 - y0) / 2 * np.sign(s) * np.abs(s) ** (2 / n)
        p = list(zip(xs, ys))
        return [p + p[1:3]]
    if ch == "1":
        xc = cx + 0.04
        return [[(xc - 0.19, y0 + 0.17), (xc, y0), (xc, y1)]]
    if ch == "2":
        ry = 0.215
        arc = _arco(cx, y0 + ry, rx, ry, 192, 380)
        return [arc + [(x0, y1), (x1 + 0.01, y1)]]
    if ch == "3":
        ym = 0.465
        rt, rb = (ym - y0) / 2, (y1 - ym) / 2
        top = _arco(cx - 0.005, y0 + rt, rx * 0.9, rt, 205, 450)
        bot = _arco(cx, ym + rb, rx, rb, 270, 515)
        return [top + bot, [(cx - 0.09, ym), (cx, ym)]]
    if ch == "4":
        xv = x1 - 0.07
        yb = 0.70
        return [[(xv, y1), (xv, y0), (x0 - 0.005, yb), (x1 + 0.02, yb)]]
    if ch == "5":
        ry = (y1 - 0.39) / 2
        cyb = 0.39 + ry
        arc = _arco(cx, cyb, rx, ry, 228, 512)
        return [[(x1, y0), (x0 + 0.015, y0), arc[0]] + arc[1:]]
    if ch == "6":
        ry = (y1 - 0.40) / 2
        cyb = 0.40 + ry
        bowl = _arco(cx, cyb, rx, ry, 0, 360)
        stem = _arco(cx, cyb, rx, cyb - y0, 180, 298)
        return [bowl + bowl[1:3], stem]
    if ch == "9":
        return [[(w - x, 1 - y) for (x, y) in p] for p in trazos("6")]
    if ch == "7":
        return [[(x0, y0), (x1, y0), (cx - 0.04, y1)]]
    if ch == "8":
        ym = 0.47
        rt, rb = (ym - y0) / 2, (y1 - ym) / 2
        top = _arco(cx, y0 + rt, rx * 0.86, rt, 0, 360)
        bot = _arco(cx, ym + rb, rx, rb, 0, 360)
        return [top + top[1:3], bot + bot[1:3]]
    if ch == "N":   # solo para el prefijo opcional "N°"
        return [[(x0, y1), (x0, y0), (x1 + 0.03, y1), (x1 + 0.03, y0)]]
    if ch == "°":
        r = 0.085
        circ = _arco(cx, y0 + 0.13, r, 0.11, 0, 360)
        return [circ + circ[1:3], [(cx - 0.11, 0.42), (cx + 0.11, 0.42)]]
    raise ValueError(ch)


def dibujar_glifo(ch):
    """Rasteriza el glifo a SS x (escala 4x) como mascara 0..1."""
    h = ALTO_MM * MM * SS
    t = TRAZO * h
    pad = int(t * 1.5)
    W = int(ANCHO_G * h + 2 * pad) + 1
    H = int(h + 2 * pad) + 1
    img = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(img)
    for poly in trazos(ch):
        pts = [(pad + x * h, pad + y * h) for (x, y) in poly]
        d.line(pts, fill=255, width=int(round(t)), joint="curve")
    m = np.asarray(img, np.float32) / 255.0
    # Leve redondeo de las esquinas (la goma moldeada no tiene aristas vivas)
    m = ndimage.gaussian_filter(m, 1.2)
    return smoothstep(0.35, 0.65, m)


# ---------------------------------------------------------------------------
# Maquina (todo lo FIJO: mismo numerador en todo el expediente)
# ---------------------------------------------------------------------------
class Maquina:
    def __init__(self):
        r = rng("maquina")
        n = N_RUEDAS
        # 2. desalineacion fija por rueda (mm / grados)
        self.dy = np.clip(r.normal(0, 0.12, n), -0.28, 0.28)
        self.dx = np.clip(r.normal(0, 0.04, n), -0.10, 0.10)
        self.rot = np.clip(r.normal(0, 0.9, n), -1.8, 1.8)
        # asiento del trinquete: cada digito de cada rueda queda un poquito distinto
        self.asiento = r.normal(0, 0.035, (n, 10))
        # altura radial de cada rueda (una rueda "alta" imprime mas cargada siempre)
        # y leve inclinacion axial (un lado del digito siempre mas claro)
        self.altura = 1.0 + np.clip(r.normal(0, 0.07, n), -0.14, 0.14)
        self.incl = np.clip(r.normal(0, 0.09, n), -0.18, 0.18)
        self._cache = {}

    def glifo(self, rueda, ch, desgaste=True):
        """Mascara del tipo de goma de (rueda, digito), con su desgaste FIJO.
        El '3' de la rueda de unidades tiene siempre la misma muesca."""
        key = (rueda, ch, desgaste)
        if key in self._cache:
            return self._cache[key]
        m = dibujar_glifo(ch)
        goma = np.ones_like(m)
        if desgaste:
            r = rng("desgaste", rueda, ch)
            # textura fija de la superficie de la goma (zonas algo mas gastadas)
            goma = 1.0 + 0.09 * value_noise(m.shape, 0.6 * MM * SS, r, 2)
            # zona gastada (aplastada): transfiere menos tinta
            if r.random() < 0.5:
                yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]]
                cy, cx = r.uniform(0.15, 0.85) * m.shape[0], r.uniform(0.2, 0.8) * m.shape[1]
                rad = r.uniform(0.4, 0.8) * MM * SS
                goma *= 1 - r.uniform(0.25, 0.45) * np.exp(-((yy - cy) ** 2 + (xx - cx) ** 2) / (2 * rad ** 2))
            # muescas en el borde (goma astillada): sin tinta
            borde = (m > 0.5) & ~ndimage.binary_erosion(m > 0.5, iterations=3)
            ys, xs = np.nonzero(borde)
            for _ in range(r.poisson(1.1)):
                i = r.integers(0, len(ys))
                rad = r.uniform(0.06, 0.16) * MM * SS
                yy, xx = np.ogrid[0:m.shape[0], 0:m.shape[1]]
                hueco = ((yy - ys[i]) ** 2 + (xx - xs[i]) ** 2) < rad ** 2
                m = np.where(hueco, 0.0, m)
            m = ndimage.gaussian_filter(m, 0.8)
        out = (m.astype(np.float32), goma.astype(np.float32))
        self._cache[key] = out
        return out


# ---------------------------------------------------------------------------
# Documento: secuencia de impresiones con estado correlacionado
# ---------------------------------------------------------------------------
def simular_documento(n):
    """Genera parametros por impresion. Todas las tiradas aleatorias se consumen
    siempre en el mismo orden (los interruptores se aplican al renderizar)."""
    r = rng("documento")
    base_x = 21.0                 # mm desde el borde derecho al centro del sello
    base_y = 12.0                 # mm desde el borde superior
    base_rot = r.uniform(-2.0, 2.0)
    vx = vy = vr = 0.0
    ciclo = int(r.integers(8, 16))      # 6. paginas hasta el siguiente re-entintado
    k = int(r.integers(2, 7))           # el expediente empieza con el sello ya usado
    L_MIN, TAU = 0.40, 6.0
    imps = []
    for i in range(n):
        # 9. deriva: AR(1) suave + ruido pequeno
        vx = 0.82 * vx + r.normal(0, 0.45)
        vy = 0.82 * vy + r.normal(0, 0.30)
        vr = 0.80 * vr + r.normal(0, 0.95)
        x = base_x + vx + r.normal(0, 0.15)
        y = base_y + vy + r.normal(0, 0.12)
        rot = float(np.clip(base_rot + vr + r.normal(0, 0.35), -4.0, 4.0))
        # 6. tinta
        if k >= ciclo:
            k = 0
            ciclo = int(r.integers(8, 16))
        tinta = L_MIN + (1 - L_MIN) * math.exp(-k / TAU)
        sobretinta = 1.0 if k == 0 else (0.4 if k == 1 else 0.0)
        # 4. presion
        ang = r.uniform(0, 2 * math.pi)
        grad = r.uniform(0.10, 0.38)
        p0 = r.normal(1.0, 0.06)
        # 8. accidentes
        u = r.random()
        doble = u < 0.05
        arrastre = 0.05 <= u < 0.085
        dob_dx, dob_dy = r.normal(0, 0.35), r.normal(0, 0.35)
        # 2. jitter por rueda en esta impresion (holgura del eje)
        jdy = r.normal(0, 0.025, N_RUEDAS)
        jrot = r.normal(0, 0.20, N_RUEDAS)
        imps.append(dict(
            folio=PRIMER_FOLIO + i, x_mm=x, y_mm=y, rot=rot,
            tinta=tinta, k=k, sobretinta=sobretinta,
            ang=ang, grad=grad, p0=p0,
            doble=bool(doble), arrastre=bool(arrastre), dob=(dob_dx, dob_dy),
            jdy=jdy.tolist(), jrot=jrot.tolist(),
            semilla=int(r.integers(0, 2**31)),
        ))
        k += 1
    return imps


# ---------------------------------------------------------------------------
# Render de UNA impresion del sello -> mapa de densidad de tinta a 4x
# ---------------------------------------------------------------------------
def pegar_max(dst, src, cy, cx):
    """Pega src centrado en (cy, cx) con maximo."""
    h, w = src.shape
    y0, x0 = int(round(cy - h / 2)), int(round(cx - w / 2))
    ys, xs = max(0, -y0), max(0, -x0)
    ye, xe = min(h, dst.shape[0] - y0), min(w, dst.shape[1] - x0)
    region = dst[y0 + ys:y0 + ye, x0 + xs:x0 + xe]
    np.maximum(region, src[ys:ye, xs:xe], out=region)


def densidad_sello(imp, maq, cfg):
    px = MM * SS
    h = ALTO_MM * px
    paso = PASO_MM * px
    marg = 2.4 * px
    num = f"{imp['folio']:06d}"
    pre_w = 1.55 * paso if cfg["prefijo_no"] else 0.0
    W = int(N_RUEDAS * paso + pre_w + 2 * marg)
    H = int(h + 2 * marg)
    tipo = np.zeros((H, W), np.float32)    # mascara del tipo de goma
    goma = np.ones((H, W), np.float32)     # transferencia fija de la goma
    r = np.random.default_rng(imp["semilla"])

    if cfg["prefijo_no"]:  # dado fijo, no rueda: sin desalineacion propia
        for j, ch in enumerate("N°"):
            m, _ = maq.glifo(90 + j, ch, False)
            pegar_max(tipo, m, marg + h / 2, marg + (j + 0.5) * paso * 0.72)

    for i, ch in enumerate(num):
        m, g = maq.glifo(i, ch, cfg["desgaste"])
        dy = dx = rot = 0.0
        if cfg["desalineacion"]:
            xn = np.linspace(-1, 1, m.shape[1], dtype=np.float32)[None, :]
            g = g * maq.altura[i] * (1 + maq.incl[i] * xn)
            dy = (maq.dy[i] + maq.asiento[i, int(ch)] + imp["jdy"][i]) * px
            dx = maq.dx[i] * px
            rot = maq.rot[i] + imp["jrot"][i]
        if rot:
            m = ndimage.rotate(m, rot, reshape=True, order=1)
            g = ndimage.rotate(g, rot, reshape=True, order=1, cval=1.0)
        cy = marg + h / 2 + dy
        cx = marg + pre_w + (i + 0.5) * paso + dx
        pegar_max(tipo, m, cy, cx)
        # textura fija de la goma de ESTE tipo, solo donde el glifo existe
        tmp = np.zeros_like(tipo)
        pegar_max(tmp, np.where(m > 0.01, g, 0), cy, cx)
        goma = np.where(tmp > 0, tmp, goma)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # 4. presion: gradiente lineal en direccion aleatoria (afecta tinta Y huecos)
    if cfg["presion"]:
        proj = ((xx - W / 2) * math.cos(imp["ang"]) + (yy - H / 2) * math.sin(imp["ang"]))
        proj /= (W / 2)
        P = imp["p0"] * (1 + imp["grad"] * proj)
    else:
        P = np.ones_like(tipo)

    # 6. tinta disponible
    L = imp["tinta"] if cfg["agotamiento"] else 0.92

    # Contacto real goma-papel: el contorno no es una curva perfecta.
    #  - mas presion -> la goma se aplasta y el trazo engorda (coherente con 4.)
    #  - borde irregular por la fibra del papel (ruido fino en el umbral)
    if cfg["cobertura"] or cfg["presion"]:
        suave = ndimage.gaussian_filter(tipo, 0.06 * px)
        thr = 0.5 - 0.22 * (P - 1.0) - 0.12 * (L - 0.7)
        if cfg["cobertura"]:
            thr = thr + 0.10 * value_noise((H, W), 0.05 * px, r, 2)
        tipo = smoothstep(thr - 0.06, thr + 0.06, suave)
    q = L * P * goma                       # transferencia local "potencial"

    # 5. bordes cargados: la goma comprimida empuja la tinta hacia el contorno
    if cfg["bordes"]:
        d_mm = ndimage.distance_transform_edt(tipo > 0.5) / px
        borde = 1.0 + (0.42 + 0.25 * (1 - L)) * np.exp(-d_mm / 0.065)
    else:
        borde = 1.0

    # 3. cobertura irregular: moteado multi-escala + huecos + grano
    if cfg["cobertura"]:
        lo = value_noise((H, W), 1.6 * px, r, 2)
        mid = value_noise((H, W), 0.35 * px, r, 2)
        fine = value_noise((H, W), 0.09 * px, r, 2)
        moteado = 1.0 + 0.11 * lo + 0.07 * mid
        # los huecos aparecen donde hay poca tinta potencial (correlacion)
        v = 0.55 * fine + 0.45 * mid
        qb = np.clip(q * borde, 0, 1.5)
        umbral = -2.4 + 3.1 * np.clip(1.0 - qb, 0, 1)
        huecos = smoothstep(umbral - 0.15, umbral + 0.25, v)
    else:
        moteado, huecos = 1.0, 1.0

    dens = tipo * np.clip(q, 0, 1.15) * borde * moteado * huecos
    if imp["sobretinta"] and cfg["agotamiento"]:
        dens *= 1.0 + 0.08 * imp["sobretinta"]

    # opcional: marco de la base, solo imprime donde la presion es mayor
    if cfg["marco"]:
        fr = np.zeros((H, W), np.float32)
        img = Image.new("L", (W, H), 0)
        dd = ImageDraw.Draw(img)
        e = 1.2 * px
        dd.rounded_rectangle([marg - e, marg - e, W - marg + e, H - marg + e],
                             radius=int(0.8 * px), outline=255, width=int(0.28 * px))
        fr = np.asarray(img, np.float32) / 255
        vis = np.clip((P - 1.02) / 0.2, 0, 1) * L
        fv = value_noise((H, W), 1.5 * px, r, 3)
        dens = dens + fr * vis * 0.7 * smoothstep(-1.2, 0.3, fv)

    # 8. doble golpe (rebote) / arrastre
    if cfg["doble"] and imp["doble"]:
        gh = ndimage.shift(dens, (imp["dob"][1] * px, imp["dob"][0] * px), order=1)
        dens = dens + 0.32 * gh * smoothstep(-0.8, 0.6, value_noise((H, W), 0.4 * px, r, 2))
    if cfg["doble"] and imp["arrastre"]:
        acc = np.zeros_like(dens)
        dirx, diry = math.cos(imp["ang"]), math.sin(imp["ang"])
        n = 8
        for s in range(1, n + 1):
            acc += ndimage.shift(dens, (diry * s * 0.06 * px, dirx * s * 0.06 * px), order=1) * (1 - s / (n + 1))
        dens = dens + 0.18 * acc / n * 3
    return np.clip(dens, 0, 1.9).astype(np.float32)


def sello_1x(imp, maq, cfg, rot_extra=0.0):
    """Rota la densidad 4x, la coloca con precision subpixel y reduce a 1x.
    Devuelve (mapa_1x, offset_y, offset_x, centro) en coordenadas de la celda."""
    d4 = densidad_sello(imp, maq, cfg)
    rot = imp["rot"] if cfg["deriva"] else -1.0
    d4 = ndimage.rotate(d4, rot + rot_extra, reshape=True, order=1)
    d4 = np.clip(d4, 0, None)
    if cfg["deriva"]:
        cx = CELDA_W - imp["x_mm"] * MM
        cy = imp["y_mm"] * MM
    else:
        cx, cy = CELDA_W - 21.0 * MM, 12.0 * MM
    X4 = cx * SS - d4.shape[1] / 2
    Y4 = cy * SS - d4.shape[0] / 2
    ix, iy = int(math.floor(X4)), int(math.floor(Y4))
    px_, py_ = ix % SS, iy % SS
    d4 = np.pad(d4, ((py_, 0), (px_, 0)))
    hh = int(math.ceil(d4.shape[0] / SS)) * SS
    ww = int(math.ceil(d4.shape[1] / SS)) * SS
    d4 = np.pad(d4, ((0, hh - d4.shape[0]), (0, ww - d4.shape[1])))
    d1 = d4.reshape(hh // SS, SS, ww // SS, SS).mean(axis=(1, 3))
    return d1, iy // SS, ix // SS


# ---------------------------------------------------------------------------
# Papel y texto de fondo
# ---------------------------------------------------------------------------
def papel(modo, pagina):
    r = rng("papel", modo, pagina)
    H, W = CELDA_H, CELDA_W
    if modo == "blanco":
        return np.full((H, W, 3), 255.0, np.float32), np.zeros((H, W), np.float32)
    base = np.array([243, 240, 232], np.float32) + r.normal(0, 1.2, 3)
    ilum = 1.0 + 0.012 * value_noise((H, W), 160, r, 2)        # iluminacion del escaner
    fibra = value_noise((H, W), 3.0, r, 2)                     # fibra del papel
    grano = r.normal(0, 1.8, (H, W))
    p = base[None, None, :] * ilum[..., None] + (1.6 * fibra + grano)[..., None]
    return p.astype(np.float32), fibra.astype(np.float32)


def texto_falso(modo, pagina):
    """Mascara de 'texto impreso' en la zona izquierda/inferior de la celda.
    Es solo CONTEXTO (no parte del sello): texto ficticio en Times 11 pt a 300 dpi
    (46 px), membrete corto arriba y cuerpo justificado a la izquierda."""
    r = rng("texto", pagina)
    img = Image.new("L", (CELDA_W, CELDA_H), 0)
    d = ImageDraw.Draw(img)
    cuerpo = fuente(42, "C:/Windows/Fonts/times.ttf")   # 10 pt
    membrete = fuente(34, "C:/Windows/Fonts/timesbd.ttf")
    palabras = ("que el expediente presentado por el administrado se encuentra conforme "
                "con lo dispuesto en el procedimiento administrativo vigente por lo cual "
                "se remite a la oficina competente para su evaluacion y tramite segun "
                "corresponda de acuerdo al informe tecnico y a los documentos adjuntos "
                "del presente oficio que obran en el folio anterior").split()
    # membrete arriba a la izquierda (2 lineas cortas)
    d.text((22, 22), "OFICINA DE TRÁMITE", font=membrete, fill=255)
    d.text((22, 60), "DOCUMENTARIO", font=membrete, fill=255)
    # a veces una linea horizontal que cruza bajo el sello (ver transparencia)
    if r.random() < 0.35:
        yl = int(r.integers(118, 168))
        d.rectangle([0, yl, CELDA_W, yl + 2], fill=255)
    # cuerpo de texto (margen derecho de la pagina ~25 mm)
    y = int(r.integers(190, 225))
    x_fin = CELDA_W - int(20 * MM) + int(r.integers(-15, 15))
    i = int(r.integers(0, len(palabras)))
    while y < CELDA_H - 20:
        x = 22 + (60 if r.random() < 0.15 else 0)
        while True:
            w = palabras[i % len(palabras)]
            ancho = d.textlength(w + " ", font=cuerpo)
            if x + ancho - 10 > x_fin:
                break
            d.text((x, y), w, font=cuerpo, fill=255)
            x += ancho
            i += 1
        y += 50
    m = np.asarray(img, np.float32) / 255
    if modo == "escaneado":
        m = ndimage.gaussian_filter(m, 0.7) * 0.55    # gris tenue y blando
    else:
        m = m * 0.92                                   # nitido y oscuro
    return m


# ---------------------------------------------------------------------------
# Composicion de una celda (esquina superior derecha de una pagina)
# ---------------------------------------------------------------------------
def celda(imp, maq, cfg, tinta="violeta", modo="escaneado", pagina=None):
    pagina = imp["folio"] if pagina is None else pagina
    fondo, fibra = papel(modo, pagina)
    t = texto_falso(modo, pagina)
    gris = np.array([38, 38, 40], np.float32) / 255
    img = fondo * (1 - t[..., None] * (1 - gris))       # tóner (multiplicativo)

    d1, oy, ox = sello_1x(imp, maq, cfg)
    dens = np.zeros((CELDA_H, CELDA_W), np.float32)
    h, w = d1.shape
    ys, xs = max(0, -oy), max(0, -ox)
    ye, xe = min(h, CELDA_H - oy), min(w, CELDA_W - ox)
    dens[oy + ys:oy + ye, ox + xs:ox + xe] = d1[ys:ye, xs:xe]

    # la tinta se absorbe en la fibra: leve sangrado + correlacion con la fibra
    sang = 0.35 + 0.35 * imp["sobretinta"]
    dens = ndimage.gaussian_filter(dens, sang)
    dens = dens + 0.10 * ndimage.gaussian_filter(dens, 1.6)
    if modo == "escaneado":
        dens = dens * (1 + 0.10 * fibra)
    else:
        # en blanco digital no hay papel: usamos un grano propio del sello
        rg = np.random.default_rng(imp["semilla"] + 1)
        dens = dens * (1 + 0.06 * value_noise(dens.shape, 3.0, rg, 2))

    # saturacion: el papel no absorbe tinta sin limite (evita "manchas negras"
    # en la impresion recien entintada; la tinta violeta sigue viendose violeta)
    dens = 1.15 * np.tanh(dens / 1.15)
    T = np.array(TINTAS[tinta], np.float32) / 255
    if cfg["multiplicativo"]:
        img = img * np.power(T[None, None, :], dens[..., None])   # Beer-Lambert
    else:
        a = np.clip(dens, 0, 1)[..., None]
        img = img * (1 - a) + 255 * T * a                          # "pegatina" opaca

    if modo == "escaneado":
        img = ndimage.gaussian_filter(img, (0.55, 0.55, 0))       # optica del escaner
        img = img + rng("sensor", pagina).normal(0, 1.1, img.shape)
    caja = (oy, ox, oy + h, ox + w)
    return np.clip(img, 0, 255).astype(np.uint8), caja


# ---------------------------------------------------------------------------
# Hojas de salida
# ---------------------------------------------------------------------------
def fuente(tam, preferida="C:/Windows/Fonts/arial.ttf"):
    for f in (preferida, "C:/Windows/Fonts/arial.ttf", "arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(f, tam)
        except OSError:
            pass
    return ImageFont.load_default()


def hoja(imps, maq, cfg, tinta, modo, ruta):
    cols, filas, g, cap = 4, 6, 18, 26
    W = cols * CELDA_W + (cols + 1) * g
    H = filas * (CELDA_H + cap) + (filas + 1) * g
    lienzo = Image.new("RGB", (W, H), (46, 49, 54))
    dr = ImageDraw.Draw(lienzo)
    f = fuente(17)
    for i, imp in enumerate(imps):
        c, fi = i % cols, i // cols
        x = g + c * (CELDA_W + g)
        y = g + fi * (CELDA_H + cap + g)
        arr, _ = celda(imp, maq, cfg, tinta, modo)
        lienzo.paste(Image.fromarray(arr), (x, y))
        extra = []
        if imp["k"] == 0:
            extra.append("re-entintado")
        if imp["doble"] and cfg["doble"]:
            extra.append("doble golpe")
        if imp["arrastre"] and cfg["doble"]:
            extra.append("arrastre")
        txt = f"pág. {imp['folio']}  ·  tinta {imp['tinta']:.2f}  ·  rot {imp['rot']:+.1f}°"
        if extra:
            txt += "  ·  " + ", ".join(extra)
        dr.text((x + 4, y + CELDA_H + 4), txt, fill=(205, 208, 214), font=f)
    lienzo.save(ruta, optimize=True)
    print("ok", ruta)


def detalle(imps, maq, ruta):
    """4 folios ampliados 3x (reescalado Lanczos del render a 300 dpi)."""
    k_min = min(range(len(imps)), key=lambda i: imps[i]["tinta"])
    k_max = max(range(len(imps)), key=lambda i: (imps[i]["tinta"], -i))
    casos = [
        (imps[k_max], "violeta", "escaneado", dict(CFG), "violeta · recién entintado · escaneado"),
        (imps[k_min], "violeta", "escaneado", dict(CFG), "violeta · tinta agotada · escaneado"),
        (imps[5], "azul", "blanco", dict(CFG), "azul de sello · PDF digital blanco"),
        (imps[9], "negro", "escaneado", dict(CFG, marco=True, prefijo_no=True),
         "negro · marco de base + 'N°' (opcionales)"),
    ]
    Z = 3
    cw, ch = 330, 120
    g, cap = 20, 34
    W = 2 * cw * Z + 3 * g
    H = 2 * (ch * Z + cap) + 3 * g
    lienzo = Image.new("RGB", (W, H), (46, 49, 54))
    dr = ImageDraw.Draw(lienzo)
    f = fuente(24)
    for j, (imp, tinta, modo, cfg, txt) in enumerate(casos):
        arr, (y0, x0, y1, x1) = celda(imp, maq, cfg, tinta, modo)
        cy, cx = (y0 + y1) // 2, (x0 + x1) // 2
        top = int(np.clip(cy - ch // 2, 0, CELDA_H - ch))
        left = int(np.clip(cx - cw // 2, 0, CELDA_W - cw))
        crop = Image.fromarray(arr[top:top + ch, left:left + cw])
        crop = crop.resize((cw * Z, ch * Z), Image.LANCZOS)
        c, fi = j % 2, j // 2
        x = g + c * (cw * Z + g)
        y = g + fi * (ch * Z + cap + g)
        lienzo.paste(crop, (x, y))
        dr.text((x + 4, y + ch * Z + 5), f"pág. {imp['folio']} · {txt}", fill=(220, 222, 226), font=f)
    lienzo.save(ruta, optimize=True)
    print("ok", ruta)


def main():
    os.makedirs(SALIDA, exist_ok=True)
    maq = Maquina()
    imps = simular_documento(N_PAGINAS)
    hoja(imps, maq, CFG, "violeta", "escaneado", os.path.join(SALIDA, "hoja.png"))
    hoja(imps, maq, CFG, "violeta", "blanco", os.path.join(SALIDA, "hoja-blanco.png"))
    hoja(imps, maq, CFG, "azul", "escaneado", os.path.join(SALIDA, "hoja-azul.png"))
    detalle(imps, maq, os.path.join(SALIDA, "detalle.png"))
    with open(os.path.join(SALIDA, "parametros.json"), "w", encoding="utf-8") as fh:
        json.dump(dict(seed=SEED, cfg=CFG,
                       maquina=dict(dy_mm=maq.dy.tolist(), dx_mm=maq.dx.tolist(), rot_deg=maq.rot.tolist()),
                       impresiones=[{k: v for k, v in i.items() if k not in ("jdy", "jrot")} for i in imps]),
                  fh, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
