"""
Experimento 04 - Folio manuscrito (lapicero azul) a partir de trazos REALES del
dataset UJI Pen Characters v2 (Universitat Jaume I / UPV, CC BY 4.0).

Pipeline:
  1. uji_parser.cargar_digitos -> trazos (mm) de los digitos 0-9 por escritor (2 muestras c/u).
  2. Preproceso por trazo: quitar puntos duplicados, recortar ganchos de inicio/fin
     (artefacto tipico del stylus sobre vidrio), suavizar con spline (scipy.splprep)
     parametrizado por indice de muestra (= tiempo, el digitalizador muestrea a ritmo
     fijo), remuestrear denso y calcular velocidad = |dp/du| (proxy de velocidad real).
  3. Variacion: muestra elegida al azar entre las del escritor + deformacion suave
     (campo senoidal de baja frecuencia) + escala/rotacion/inclinacion + linea base +
     espaciado; deriva lenta (paseo aleatorio amortiguado) de pagina en pagina.
  4. Boligrafo: ancho ~0.40 mm que crece con la presion y baja con la velocidad;
     densidad de tinta igual; saltos de tinta = textura de grano de papel umbralizada
     segun "hambre de tinta" (rapido + poca presion); gota al inicio de algunos trazos;
     afinamiento y aclarado al final; bordes algo mas oscuros que el centro;
     cruces de trazos mas oscuros (composicion 1-prod(1-a)).
  5. Color ~rgb(30,45,140) con leve variacion, mezcla multiplicativa sobre el papel.
     Se renderiza a 4x (supersampling) y se reduce a 300 dpi.

Ejecutar (modo aislado):
    python -I generar.py
Salidas en salida/. Todo determinista (semillas fijas).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _arranque  # noqa: F401  (habilita numpy/PIL/scipy bajo python -I)
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.interpolate import splprep, splev
from scipy.spatial import cKDTree
from uji_parser import cargar_digitos, quitar_duplicados

AQUI = os.path.dirname(os.path.abspath(__file__))
DATOS = os.path.join(AQUI, "datos", "v2", "ujipenchars2.txt")
SALIDA = os.path.join(AQUI, "salida")

DPI = 300
PXMM = DPI / 25.4          # 11.81 px por mm
SS = 4                      # supersampling
PXMM_SS = PXMM * SS
TINTA = np.array([30, 45, 140], dtype=np.float64)

# Escritores elegidos tras revisar salida/_todos.png (ver INFORME.md)
ESCRITOR_PRINCIPAL = "W07"
ESCRITORES_FILAS = ["W07", "W18", "W54"]
ESCRITORES_CRUDOS = ["W01", "W07", "W18", "W19", "W54", "W60"]


# ---------------------------------------------------------------------------
# 1-2. Carga y preproceso de trazos
# ---------------------------------------------------------------------------
def recortar_ganchos(t, h):
    """Quita ganchos de apoyo/levantado: tramo inicial/final corto (< 7% del alto)
    cuya direccion se desvia > 70 grados de la del tramo siguiente."""
    def corte(t):
        if len(t) < 6:
            return 0
        d = np.cumsum(np.r_[0, np.hypot(*np.diff(t, axis=0).T)])
        k = int(np.searchsorted(d, 0.07 * h))
        m = int(np.searchsorted(d, 0.07 * h + 0.12 * h))
        if k < 1 or m >= len(t) or m <= k:
            return 0
        a, b = t[k] - t[0], t[m] - t[k]
        na, nb = np.linalg.norm(a), np.linalg.norm(b)
        if na < 1e-6 or nb < 1e-6:
            return 0
        cos = np.dot(a, b) / (na * nb)
        return k if cos < np.cos(np.radians(70)) else 0
    i0 = corte(t)
    t = t[i0:]
    i1 = corte(t[::-1])
    if i1:
        t = t[:len(t) - i1]
    return t


def suavizar(t, paso_mm=0.01):
    """Spline cubico de suavizado parametrizado por indice (tiempo). Devuelve
    puntos densos remuestreados por longitud de arco y velocidad (mm/muestra)."""
    n = len(t)
    if n < 4:
        # trazo minimo (punto o segmento): interpolar lineal
        if n == 1:
            t = np.vstack([t, t + [0.05, 0.05]])
        L = np.hypot(*np.diff(t, axis=0).T).sum()
        m = max(2, int(L / paso_mm))
        u = np.linspace(0, 1, m)
        p = np.column_stack([np.interp(u, np.linspace(0, 1, len(t)), t[:, i]) for i in range(2)])
        return p, np.full(m, 0.3)
    u = np.arange(n, dtype=float)
    tck, _ = splprep([t[:, 0], t[:, 1]], u=u, s=n * 0.025 ** 2, k=3)
    uu = np.linspace(0, n - 1, n * 40)
    x, y = splev(uu, tck)
    dx, dy = splev(uu, tck, der=1)
    vel = np.hypot(dx, dy)                       # mm por muestra
    s = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
    m = max(2, int(s[-1] / paso_mm))
    sr = np.linspace(0, s[-1], m)
    p = np.column_stack([np.interp(sr, s, x), np.interp(sr, s, y)])
    v = np.interp(sr, s, vel)
    return p, v


def preparar(datos):
    """escritor -> digito -> [muestra]; muestra = lista de (pts_mm, vel), normalizada
    con esquina inferior izquierda en (0,0) (y hacia abajo => alturas negativas)."""
    out = {}
    for w, chars in datos.items():
        out[w] = {}
        for c, ms in chars.items():
            lst = []
            for m in ms:
                P = np.vstack(m["trazos"])
                h = np.ptp(P[:, 1]) + 1e-6
                trazos = []
                for t in m["trazos"]:
                    t = quitar_duplicados(t)
                    t = recortar_ganchos(t, h)
                    trazos.append(suavizar(t))
                allp = np.vstack([p for p, _ in trazos])
                x0, y1 = allp[:, 0].min(), allp[:, 1].max()
                trazos = [(p - [x0, y1], v) for p, v in trazos]
                lst.append(trazos)
            out[w][c] = lst
        # estadisticas del escritor
        hs = [np.ptp(np.vstack([p for p, _ in s])[:, 1]) for c in out[w] for s in out[w][c]]
        vs = np.concatenate([v for c in out[w] for s in out[w][c] for _, v in s])
        out[w]["_h"] = float(np.median(hs))
        out[w]["_v"] = float(np.median(vs))
    return out


# ---------------------------------------------------------------------------
# 3. Variacion
# ---------------------------------------------------------------------------
class Deriva:
    """Paseo aleatorio amortiguado: estado del escritor que cambia lento entre paginas."""
    def __init__(self, rng):
        self.rng = rng
        self.s = dict(escala=0.0, rot=0.0, incl=0.0, dx=0.0, dy=0.0, esp=0.0, presion=0.0)
        self.sig = dict(escala=0.025, rot=0.7, incl=0.025, dx=0.9, dy=0.6, esp=0.04, presion=0.05)

    def paso(self):
        for k in self.s:
            self.s[k] = 0.8 * self.s[k] + self.rng.normal(0, self.sig[k])
        return dict(self.s)


def campo_suave(rng, amp):
    """Deformacion suave: suma de 3 senoides 2D de baja frecuencia (en unidades de alto)."""
    comps = []
    for _ in range(3):
        f = rng.uniform(0.35, 1.0) * 2 * np.pi
        ang = rng.uniform(0, 2 * np.pi)
        fase = rng.uniform(0, 2 * np.pi, 2)
        a = rng.normal(0, amp, 2)
        comps.append((f, np.cos(ang), np.sin(ang), fase, a))

    def apl(p, h):
        q = p / h
        d = np.zeros_like(p)
        for f, cx, sy, fase, a in comps:
            arg = f * (q[:, 0] * cx + q[:, 1] * sy)
            d[:, 0] += a[0] * np.sin(arg + fase[0])
            d[:, 1] += a[1] * np.sin(arg + fase[1])
        return p + d * h
    return apl


def componer(texto, W, rng, est, alto_mm):
    """Arma un numero con los trazos del escritor W. Devuelve lista de trazos
    [(pts_mm, vel_norm)] con origen en el inicio de la linea base (y hacia abajo)."""
    escala_w = alto_mm / W["_h"] * (1 + est["escala"])
    rot_lin = np.radians(est["rot"] + rng.normal(0, 0.6))
    incl = est["incl"] + rng.normal(0, 0.015)
    gap = (0.22 + est["esp"]) * alto_mm
    x = 0.0
    trazos = []
    for c in texto:
        muestra = W[c][rng.integers(len(W[c]))]
        def_ = campo_suave(rng, 0.016)
        h_m = np.ptp(np.vstack([p for p, _ in muestra])[:, 1])
        # digitos del dataset con altura atipica (p.ej. un 0 enorme) se acercan a la mediana
        s = escala_w * (W["_h"] / h_m) ** 0.6 * rng.normal(1, 0.035)
        r = np.radians(rng.normal(0, 1.5))
        R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
        base = rng.normal(0, 0.035 * alto_mm)
        ts = []
        for p, v in muestra:
            q = def_(p, W["_h"]) * s
            q = q @ R.T
            q[:, 0] += -incl * q[:, 1]          # inclinacion (y negativa hacia arriba)
            ts.append((q, v / W["_v"]))
        allp = np.vstack([q for q, _ in ts])
        x0, y1 = allp[:, 0].min(), allp[:, 1].max()
        for q, v in ts:
            q = q - [x0, y1] + [x, base]
            trazos.append((q, v))
        x += np.ptp(allp[:, 0]) + gap * rng.normal(1, 0.18)
    # rotacion de la linea completa
    Rl = np.array([[np.cos(rot_lin), -np.sin(rot_lin)], [np.sin(rot_lin), np.cos(rot_lin)]])
    return [(q @ Rl.T, v) for q, v in trazos]


# ---------------------------------------------------------------------------
# 4. Boligrafo
# ---------------------------------------------------------------------------
def ruido_grano(shape, rng, escala_px):
    g = ndimage.gaussian_filter(rng.normal(size=shape), escala_px)
    g2 = ndimage.gaussian_filter(rng.normal(size=shape), escala_px * 3.5)
    g = g / (g.std() + 1e-9) + 0.6 * g2 / (g2.std() + 1e-9)
    return g / g.std()


def suave_ruido1d(rng, n, largo):
    r = ndimage.gaussian_filter1d(rng.normal(size=n), max(1, largo))
    return r / (r.std() + 1e-9)


def render_tinta(trazos, shape_ss, origen_px, rng, presion_base=0.0, ancho_mm=0.36):
    """Devuelve mapa alfa (0..1) en resolucion SS. trazos en mm; origen_px = posicion
    SS del origen del numero. Cada trazo se rasteriza con un arbol KD sobre su linea
    central densa: para cada pixel se toma la muestra mas cercana (distancia, ancho,
    densidad, presion, longitud de arco) -> perfil transversal + textura de saltos."""
    H, Wd = shape_ss
    alfa_total = np.zeros(shape_ss)
    # textura solo en la caja del numero (ahorra tiempo)
    P = np.vstack([q for q, _ in trazos]) * PXMM_SS + origen_px
    bx0, by0 = np.maximum(np.floor(P.min(axis=0)).astype(int) - 40, 0)
    bx1, by1 = np.ceil(P.max(axis=0)).astype(int) + 40
    bx1, by1 = min(bx1, Wd), min(by1, H)
    grano = np.zeros(shape_ss)
    grano[by0:by1, bx0:bx1] = ruido_grano((by1 - by0, bx1 - bx0), rng, 1.3)   # diente del papel
    # textura de "rayas" de la bolita: ruido 2D indexado por (arco, distancia transversal),
    # estirado a lo largo del trazo -> los saltos salen como estrias paralelas al trazo
    estria = ndimage.gaussian_filter(rng.normal(size=(64, 4096)), (1.1, 9.0), mode="wrap")
    estria /= estria.std()
    for k, (p_mm, vn) in enumerate(trazos):
        p = p_mm * PXMM_SS + origen_px
        n = len(p)
        if n < 2:
            continue
        seg = np.hypot(*np.diff(p, axis=0).T)
        s_px = np.r_[0, np.cumsum(seg)]
        s = s_px / PXMM_SS                          # mm recorridos
        L = s[-1]
        vnn = np.clip(ndimage.gaussian_filter1d(vn, 30), 0, 2.5)
        # presion simulada: entrada rapida, salida mas larga (levantar), ruido lento
        ent = np.clip(s / 0.30, 0, 1) ** 0.5
        sal = np.clip((L - s) / 0.8, 0, 1) ** 0.7
        afin = 0.50 + 0.50 * np.clip((L - s) / 0.45, 0, 1) ** 0.6   # afinamiento al levantar
        pres = (0.85 + presion_base + 0.08 * suave_ruido1d(rng, n, 150)) * (0.45 + 0.55 * ent) * (0.35 + 0.65 * sal)
        pres = pres * (1.10 - 0.14 * vnn)
        # curvatura (tinta acumulada en giros cerrados y lentos)
        d1 = np.gradient(p, axis=0)
        tang = d1 / (np.hypot(d1[:, 0], d1[:, 1])[:, None] + 1e-9)
        ang = np.unwrap(np.arctan2(d1[:, 1], d1[:, 0]))
        curv = np.abs(ndimage.gaussian_filter1d(np.gradient(ang), 6)) * PXMM_SS
        ancho = ancho_mm * PXMM_SS * (0.78 + 0.25 * np.clip(pres, 0, 1.3)) * (1.04 - 0.08 * np.clip(vnn, 0, 2)) * afin
        # trazos descendentes (dy>0) cargan algo mas de tinta que los ascendentes
        bajada = ndimage.gaussian_filter1d(tang[:, 1], 20)
        dens = np.clip(0.80 + 0.22 * pres - 0.10 * np.clip(vnn, 0, 1.6) + 0.06 * bajada
                       + 0.10 * np.clip(curv / 25, 0, 1), 0.25, 1.0)
        # hambre de tinta -> umbral de saltos (mas alto = mas saltos)
        hambre = np.clip(0.4 * np.clip(vnn - 0.8, 0, 1.2) + 1.0 * np.clip(0.8 - pres, 0, 1), 0, 1.6)
        umbral = -2.2 + 2.4 * hambre
        gota = rng.random() < 0.20                  # gota de tinta al inicio de algunos trazos
        off = rng.integers(0, 4096)
        # region de pixeles del trazo
        rmax = ancho.max() * 0.5 + 3
        x0, y0 = np.floor(p.min(axis=0) - rmax).astype(int)
        x1, y1 = np.ceil(p.max(axis=0) + rmax).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, Wd - 1), min(y1, H - 1)
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        pix = np.column_stack([xx.ravel(), yy.ravel()]).astype(float)
        dist, idx = cKDTree(p).query(pix, distance_upper_bound=rmax)
        ok = np.isfinite(dist)
        a = np.zeros(len(pix))
        di, ii = dist[ok], idx[ok]
        r = di / (ancho[ii] * 0.5)
        # perfil transversal: centro algo mas claro, bordes mas oscuros; borde AA ~1 px SS
        perfil = 0.86 + 0.14 * np.clip(r, 0, 1) ** 2
        borde = np.clip((ancho[ii] * 0.5 - di) / 1.0 + 0.5, 0, 1)
        # distancia transversal con signo (para la textura de estrias)
        rel = pix[ok] - p[ii]
        dtrans = rel[:, 0] * (-tang[ii, 1]) + rel[:, 1] * tang[ii, 0]
        e = estria[(np.round(dtrans * 1.6).astype(int) + 32) % 64,
                   (np.round(s_px[ii] * 0.9).astype(int) + off) % 4096]
        g = 0.55 * grano[yy.ravel()[ok], xx.ravel()[ok]] + 0.85 * e
        salto = np.clip((g - umbral[ii]) / 0.6 + 0.5, 0, 1)
        salto = 0.38 + 0.62 * salto                 # el salto aclara, no borra del todo
        a[ok] = dens[ii] * perfil * borde * salto
        if gota:
            # pequena acumulacion de tinta, apenas mas ancha que el trazo
            c0 = p[min(6, n - 1)]
            rg = ancho[0] * 0.5 * rng.uniform(1.0, 1.18)
            dg = np.hypot(pix[:, 0] - c0[0], pix[:, 1] - c0[1])
            a = np.maximum(a, np.clip((rg - dg) / 1.8 + 0.5, 0, 1) * 0.93)
        a = a.reshape(yy.shape)
        sub = alfa_total[y0:y1 + 1, x0:x1 + 1]
        alfa_total[y0:y1 + 1, x0:x1 + 1] = 1 - (1 - sub) * (1 - a)
    return alfa_total


def reducir(a_ss):
    """Reduce un mapa SS a 1x promediando bloques SSxSS."""
    H, W = a_ss.shape
    H2, W2 = H // SS, W // SS
    return a_ss[:H2 * SS, :W2 * SS].reshape(H2, SS, W2, SS).mean(axis=(1, 3))


# ---------------------------------------------------------------------------
# Papel
# ---------------------------------------------------------------------------
def papel(shape, rng, escaneado=True, limite_cab=None):
    """limite_cab: x maximo (px) del encabezado, para que no choque con el folio
    (quien folia escribe en el espacio libre)."""
    H, W = shape
    if not escaneado:
        return np.full((H, W, 3), 255.0)
    base = np.array([0xF3, 0xF0, 0xE8], dtype=float)
    img = np.ones((H, W, 3)) * base
    lento = ndimage.gaussian_filter(rng.normal(size=(H // 8 + 1, W // 8 + 1)), 6)
    lento = np.kron(lento / (lento.std() + 1e-9), np.ones((8, 8)))[:H, :W]
    fino = ndimage.gaussian_filter(rng.normal(size=(H, W)), 0.7)
    fino /= fino.std()
    img += (2.0 * lento + 1.6 * fino)[..., None]
    # texto impreso tenue: encabezado a la izquierda y cuerpo abajo, con margen
    # derecho de pagina (~2-2.5 cm) libre, que es donde se escribe el folio.
    capa = Image.new("L", (W, H), 0)
    dr = ImageDraw.Draw(capa)
    f_cab = fuente(int(rng.integers(26, 31)), "arial.ttf")
    f_cue = fuente(int(rng.integers(40, 44)), "times.ttf")
    y = int(rng.integers(45, 75))
    cab = CABECERAS[rng.integers(len(CABECERAS))]
    lim = limite_cab if limite_cab is not None else W
    for linea in cab:                                       # encabezado institucional generico
        x0 = int(rng.integers(22, 34))
        if x0 + dr.textlength(linea, font=f_cab) <= lim:   # si chocaria con el folio, se omite
            dr.text((x0, y), linea, fill=165, font=f_cab)
        y += 36
    y = int(rng.integers(255, 300))
    margen_der = W - int(rng.integers(210, 300))
    while y < H - 10:                                       # cuerpo
        dr.text((25, y), frase(rng, margen_der - 25, f_cue, dr), fill=185, font=f_cue)
        y += int(rng.integers(50, 56))
    capa = np.asarray(capa, dtype=float) / 255.0
    capa = ndimage.gaussian_filter(capa, 0.55)             # desenfoque de escaneo
    img = img * (1 - 0.62 * capa[..., None]) + np.array([55, 55, 58]) * 0.62 * capa[..., None]
    return img


CABECERAS = [("GERENCIA DE", "ADMINISTRACION", "Oficina de Tramite"),
             ("SUB GERENCIA", "ASESORIA LEGAL", "Exp. N.\u00ba"),
             ("OFICINA GENERAL", "DE ARCHIVO"),
             ("INFORME", "Logistica", "Ref.:")]


PALABRAS = ("de la el que en los se del las por un para con una su al lo como mas pero sus "
            "expediente resolucion articulo conforme plazo administrado procedimiento "
            "solicitud presente informe tramite oficina documento fecha dias habiles "
            "notificacion recurso apelacion gerencia municipal mediante dispone norma "
            "establecido respecto acuerdo emitido sede area legal pago monto").split()


def frase(rng, ancho_px, f, dr):
    """Palabras al azar hasta llenar ancho_px (texto de relleno, solo visual)."""
    t = ""
    while True:
        w = PALABRAS[rng.integers(len(PALABRAS))]
        c = (t + " " + w).strip()
        if dr.textlength(c, font=f) > ancho_px:
            return t
        t = c


def componer_celda(texto, W, rng, est, escaneado=True, celda=(400, 590), alto_mm=7.0):
    """Una esquina superior derecha de pagina (celda en px a 300 dpi) con su folio."""
    H, Wd = celda
    trazos = componer(texto, W, rng, est, alto_mm * (1 + 0.0))
    allp = np.vstack([q for q, _ in trazos])
    ancho_num = np.ptp(allp[:, 0])
    # posicion: borde derecho del numero a ~16-22 mm del borde derecho, linea base ~15 mm del borde sup
    xr = Wd / PXMM - (18 + est["dx"])
    yb = 16 + est["dy"]
    origen = np.array([xr - ancho_num, yb]) * PXMM_SS
    fondo = papel(celda, rng, escaneado, limite_cab=(xr - ancho_num) * PXMM - 22)
    alfa_ss = render_tinta(trazos, (H * SS, Wd * SS), origen, rng,
                           presion_base=est["presion"], ancho_mm=0.34)
    alfa = reducir(alfa_ss)
    if escaneado:
        alfa = ndimage.gaussian_filter(alfa, 0.35)     # suavizado de escaner
    tinta = TINTA + rng.normal(0, 4, 3)
    tinta = np.clip(tinta, 0, 255)
    out = fondo * (1 - alfa[..., None] + alfa[..., None] * tinta / 255.0)
    if escaneado:
        out += rng.normal(0, 1.6, out.shape)
    return np.clip(out, 0, 255).astype(np.uint8), (xr - ancho_num / 2, yb)


# ---------------------------------------------------------------------------
# Salidas
# ---------------------------------------------------------------------------
def fuente(tam, pref="arial.ttf"):
    for f in [pref, "C:/Windows/Fonts/" + pref, "arial.ttf", "DejaVuSans.ttf"]:
        try:
            return ImageFont.truetype(f, tam)
        except OSError:
            pass
    return ImageFont.load_default()


def muestras_crudas(datos, escritores, ruta, escala=11.0):
    """Digitos tal como vienen (trazo simple de 1 px + puntos de muestreo)."""
    cw, ch = 150, 200
    img = Image.new("RGB", (90 + 10 * cw * 2, 30 + len(escritores) * ch), "white")
    dr = ImageDraw.Draw(img)
    f = fuente(16)
    for j in range(10):
        dr.text((90 + j * 2 * cw + cw - 5, 5), str(j), fill="black", font=f)
    for i, w in enumerate(escritores):
        dr.text((8, 30 + i * ch + ch // 2), w, fill="black", font=f)
        for j, c in enumerate("0123456789"):
            for r, m in enumerate(datos[w][c][:2]):
                ox, oy = 90 + (2 * j + r) * cw, 30 + i * ch
                dr.rectangle([ox, oy, ox + cw - 2, oy + ch - 2], outline=(225, 225, 225))
                P = np.vstack(m["trazos"])
                cx, cy = P[:, 0].mean(), P[:, 1].mean()
                for t in m["trazos"]:
                    q = [((x - cx) * escala + ox + cw / 2, (y - cy) * escala + oy + ch / 2) for x, y in t]
                    if len(q) > 1:
                        dr.line(q, fill=(20, 20, 20), width=1)
                    for x, y in q:
                        dr.point((x, y), fill=(220, 40, 40))
    img.save(ruta)


def hoja(prep, w, ruta, escaneado, semilla, cols=4, filas=6, desde=127, sep=14):
    rng = np.random.default_rng(semilla)
    der = Deriva(np.random.default_rng(semilla + 1))
    H, Wd = 400, 590
    img = Image.new("RGB", (cols * Wd + (cols + 1) * sep, filas * H + (filas + 1) * sep), (120, 120, 120))
    celdas = []
    for k in range(cols * filas):
        est = der.paso()
        arr, pos = componer_celda(str(desde + k), prep[w], rng, est, escaneado)
        celdas.append((arr, pos))
        r, c = divmod(k, cols)
        img.paste(Image.fromarray(arr), (sep + c * (Wd + sep), sep + r * (H + sep)))
    img.save(ruta)
    return celdas


def escritores_img(prep, ws, ruta, semilla):
    """3 escritores (bandas), mismo rango 127-150, recortes compactos 12 x 2 por banda."""
    cw, chh = 300, 150
    sep, lab = 6, 70
    img = Image.new("RGB", (lab + 12 * (cw + sep), len(ws) * (2 * (chh + sep) + 20)), (255, 255, 255))
    dr = ImageDraw.Draw(img)
    f = fuente(20)
    for i, w in enumerate(ws):
        rng = np.random.default_rng(semilla + 10 * i)
        der = Deriva(np.random.default_rng(semilla + 10 * i + 1))
        y0 = i * (2 * (chh + sep) + 20) + 10
        dr.text((8, y0 + chh), w, fill=(0, 0, 0), font=f)
        for k in range(24):
            est = der.paso()
            arr, (xc, yb) = componer_celda(str(127 + k), prep[w], rng, est, escaneado=True)
            cx = int(xc * PXMM) - cw // 2
            cy = int(yb * PXMM) - 110
            cx = max(0, min(cx, arr.shape[1] - cw)); cy = max(0, min(cy, arr.shape[0] - chh))
            crop = arr[cy:cy + chh, cx:cx + cw]
            r, c = divmod(k, 12)
            img.paste(Image.fromarray(crop), (lab + c * (cw + sep), y0 + r * (chh + sep)))
    img.save(ruta)


def detalle(celdas, idxs, ruta, z=3):
    cw, chh = 290, 145
    tiles = []
    for i in idxs:
        arr, (xc, yb) = celdas[i]
        cx = min(max(0, int(xc * PXMM) - cw // 2), arr.shape[1] - cw)
        cy = max(0, int(yb * PXMM) - 115)
        crop = Image.fromarray(arr[cy:cy + chh, cx:cx + cw])
        tiles.append(crop.resize((cw * z, chh * z), Image.LANCZOS))
    img = Image.new("RGB", (2 * cw * z + 30, 2 * chh * z + 30), (90, 90, 90))
    for k, t in enumerate(tiles):
        r, c = divmod(k, 2)
        img.paste(t, (10 + c * (cw * z + 10), 10 + r * (chh * z + 10)))
    img.save(ruta)


def exportar_json(prep, ruta, escritores):
    """Empaquetado candidato para la app: por escritor y digito, trazos remuestreados
    cada ~0.25 mm (en alto normalizado = 1000), enteros, sin velocidad (se recalcula
    desde el espaciado si se remuestrea por tiempo) -> aqui se guarda v cuantizada."""
    out = {}
    for w in escritores:
        Wd = prep[w]
        h = Wd["_h"]
        out[w] = {}
        for c in "0123456789":
            out[w][c] = []
            for muestra in Wd[c]:
                tr = []
                for p, v in muestra:
                    paso = max(1, int(0.25 / 0.01))
                    q = np.round(p[::paso] / h * 1000).astype(int)
                    vv = np.round(np.clip(v[::paso] / Wd["_v"], 0, 2.55) * 100).astype(int)
                    tr.append(np.column_stack([q, vv]).ravel().tolist())
                out[w][c].append(tr)
    s = json.dumps(out, separators=(",", ":"))
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(s)
    return len(s.encode())


def main():
    os.makedirs(SALIDA, exist_ok=True)
    datos = cargar_digitos(DATOS)
    todos = sorted(datos)
    if "--todos" in sys.argv:
        for i in range(0, len(todos), 12):
            muestras_crudas(datos, todos[i:i + 12], os.path.join(SALIDA, f"_todos_{i // 12}.png"))
        return
    muestras_crudas(datos, ESCRITORES_CRUDOS, os.path.join(SALIDA, "muestras-crudas.png"))
    prep = preparar({w: datos[w] for w in set(ESCRITORES_FILAS + [ESCRITOR_PRINCIPAL])})
    celdas = hoja(prep, ESCRITOR_PRINCIPAL, os.path.join(SALIDA, "hoja.png"), True, 2026)
    hoja(prep, ESCRITOR_PRINCIPAL, os.path.join(SALIDA, "hoja-blanco.png"), False, 2026)
    escritores_img(prep, ESCRITORES_FILAS, os.path.join(SALIDA, "escritores.png"), 77)
    detalle(celdas, [0, 7, 13, 22], os.path.join(SALIDA, "detalle.png"))
    if "--json" in sys.argv:
        prep_all = preparar(datos)
        n = exportar_json(prep_all, os.path.join(SALIDA, "_digitos-todos.json"), todos)
        n1 = exportar_json(prep_all, os.path.join(SALIDA, "_digitos-1escritor.json"), [ESCRITOR_PRINCIPAL])
        print(f"JSON todos: {n/1024:.1f} KB ; 1 escritor: {n1/1024:.1f} KB")


if __name__ == "__main__":
    main()
