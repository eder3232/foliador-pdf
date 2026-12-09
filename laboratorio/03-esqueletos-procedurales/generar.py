#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Experimento 03 — Folios "escritos a mano" con bolígrafo azul a partir de
ESQUELETOS DE TRAZO PROCEDURALES (sin dataset).

Pipeline (cada paso es una sección de este archivo):
  1. Esqueletos: cada dígito 0-9 es una lista de trazos; cada trazo es una lista
     de "piezas" (Catmull-Rom centrípeto) unidas en esquinas. El orden de los
     puntos es el orden/dirección real de escritura. Varios dígitos tienen
     alófonos (formas alternativas).
  2. Perfil de escritor (fijo para todo el expediente): inclinación, tamaño,
     ancho, espaciado, tilt de línea base, alófonos preferidos, presión,
     velocidad, deformaciones de estilo propias por dígito, bolígrafo.
  3. Variación por instancia: ruido CORRELACIONADO sobre los puntos de control
     (afín + campo de deformación suave + ruido suavizado a lo largo del
     trazo), escala/rotación/línea base por dígito, espaciado (a veces se tocan)
     y deriva lenta a lo largo del expediente (cansancio + "humor" del día).
  4. Cinemática: re-muestreo por longitud de arco; velocidad = perfil en
     campana por pieza (mínimo-jerk simplificado, lento en esquinas) x ley de
     potencia 2/3 (lento en curvas cerradas). Se integran tiempos.
  5. Bolígrafo: ancho/densidad de tinta dependen de presión y velocidad;
     saltos de tinta (hazard ∝ velocidad² y dirección/sentido de giro), gota al
     inicio, cola afinada al levantar, estrías del bolígrafo, grano de papel,
     bordes más oscuros. Modelo Beer-Lambert (densidad óptica) => mezcla
     multiplicativa sobre el papel. Raster con supersampling 4x usando EDT.
  6. Exportación: PNG (hojas) y SVG vectorial (contornos rellenos por segmento).

Determinista: todo sale de SEED y de semillas derivadas (escritor, folio).
Uso:  python generar.py
"""
import io
import math
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage

BASE = Path(__file__).resolve().parent
OUT = BASE / "salida"
OUT.mkdir(exist_ok=True)

DPI = 300
MM = DPI / 25.4          # px por mm a 300 dpi (~11.81)
SS = 4                   # supersampling
DS = 0.01                # paso de muestreo del trazo (mm) => ~0.47 px a 4x
SEED = 20261209
CELL_W, CELL_H = 590, 400  # ~5 x 3.4 cm
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
FONT_DIR = Path(r"C:\Windows\Fonts")


def rng_for(*keys):
    """RNG determinista derivado de SEED y de una tupla de claves."""
    ints = [SEED]
    for k in keys:
        if isinstance(k, str):
            ints.extend(ord(c) for c in k)
        else:
            ints.append(int(k))
    return np.random.default_rng(ints)


def smooth_noise(n, sigma, rng):
    """Ruido 1D suave (gaussiano filtrado), desviación ~1. sigma en muestras."""
    if n <= 1:
        return np.zeros(n)
    pad = int(3 * sigma) + 2
    w = rng.normal(size=n + 2 * pad)
    sg = max(sigma, 0.5)
    s = ndimage.gaussian_filter1d(w, sg)[pad:pad + n]
    # normaliza con la desviación TEÓRICA del filtro (no la empírica: con pocas
    # muestras la empírica es diminuta y dividir por ella explota el ruido)
    return s * math.sqrt(2 * math.sqrt(math.pi) * sg)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# =============================================================================
# 1. ESQUELETOS
# Coordenadas en "unidades de altura": baseline y=0, altura de cifra y=1, y hacia
# ARRIBA. trazo = [pieza, pieza, ...]; pieza = [(x,y), ...]; piezas consecutivas
# comparten el punto de unión (= esquina, la mano casi se detiene ahí).
# El orden de los puntos = orden en que se escribe.
# =============================================================================
G = {
    "0": {
        # empieza arriba, baja por la izquierda (antihorario), cierra arriba
        # con un leve sobrepaso
        "cerrado": [[[(0.38, 0.97), (0.18, 0.9), (0.05, 0.62), (0.07, 0.22), (0.24, 0.0),
                      (0.45, 0.08), (0.56, 0.42), (0.51, 0.8), (0.36, 0.99), (0.21, 0.94)]]],
        "abierto": [[[(0.40, 0.96), (0.19, 0.91), (0.06, 0.62), (0.07, 0.22), (0.25, 0.0),
                      (0.46, 0.09), (0.56, 0.43), (0.52, 0.8), (0.42, 0.95)]]],
    },
    "1": {
        # gancho (rayita inicial) y bajada recta, típico latino
        "gancho": [[[(0.07, 0.74), (0.19, 0.86), (0.30, 1.0)],
                    [(0.30, 1.0), (0.29, 0.5), (0.27, 0.0)]]],
        "gancho_corto": [[[(0.14, 0.83), (0.22, 0.91), (0.29, 1.0)],
                          [(0.29, 1.0), (0.28, 0.5), (0.27, 0.0)]]],
    },
    "2": {
        "esquina": [[[(0.04, 0.74), (0.13, 0.92), (0.31, 0.995), (0.49, 0.9), (0.52, 0.7),
                      (0.41, 0.46), (0.2, 0.2), (0.02, 0.01)],
                     [(0.02, 0.01), (0.3, 0.03), (0.6, 0.0)]]],
        "redondo": [[[(0.04, 0.74), (0.13, 0.92), (0.31, 0.995), (0.49, 0.9), (0.52, 0.7),
                      (0.41, 0.46), (0.17, 0.17), (0.05, 0.04), (0.11, 0.0), (0.32, 0.04),
                      (0.6, 0.01)]]],
    },
    "3": {
        # dos panzas con cúspide en el medio
        "curvo": [[[(0.05, 0.85), (0.22, 0.99), (0.42, 0.97), (0.5, 0.8), (0.42, 0.62),
                    (0.21, 0.53)],
                   [(0.21, 0.53), (0.44, 0.47), (0.56, 0.27), (0.48, 0.07), (0.27, 0.0),
                    (0.02, 0.1)]]],
        "techo_plano": [[[(0.04, 0.98), (0.3, 0.99), (0.52, 0.98)],
                         [(0.52, 0.98), (0.36, 0.76), (0.2, 0.56)],
                         [(0.2, 0.56), (0.42, 0.52), (0.56, 0.3), (0.48, 0.08), (0.27, 0.0),
                          (0.02, 0.1)]]],
    },
    "4": {
        # abierto: diagonal + barra en un trazo, vertical aparte sin tocar arriba
        "abierto": [[[(0.33, 1.0), (0.17, 0.64), (0.02, 0.33)],
                     [(0.02, 0.33), (0.3, 0.335), (0.6, 0.34)]],
                    [[(0.47, 0.76), (0.455, 0.38), (0.44, -0.02)]]],
        # cerrado: la vertical nace en el vértice superior
        "cerrado": [[[(0.43, 1.0), (0.22, 0.66), (0.02, 0.32)],
                     [(0.02, 0.32), (0.3, 0.325), (0.6, 0.33)]],
                    [[(0.43, 1.0), (0.425, 0.5), (0.415, -0.02)]]],
    },
    "5": {
        # bajada + panza en un trazo; la "bandera" superior se agrega al final
        "normal": [[[(0.13, 0.98), (0.09, 0.58)],
                    [(0.09, 0.58), (0.26, 0.64), (0.46, 0.57), (0.55, 0.35), (0.48, 0.1),
                     (0.29, 0.0), (0.1, 0.03), (0.0, 0.13)]],
                   [[(0.13, 0.99), (0.34, 1.0), (0.56, 1.0)]]],
    },
    "6": {
        "normal": [[[(0.47, 0.98), (0.27, 0.85), (0.1, 0.57), (0.05, 0.24), (0.18, 0.02),
                     (0.38, 0.0), (0.53, 0.16), (0.49, 0.42), (0.3, 0.5), (0.12, 0.41),
                     (0.07, 0.29)]]],
    },
    "7": {
        "simple": [[[(0.03, 0.97), (0.3, 0.99), (0.57, 0.98)],
                    [(0.57, 0.98), (0.39, 0.55), (0.23, 0.0)]]],
        "cruzado": [[[(0.03, 0.97), (0.3, 0.99), (0.57, 0.98)],
                     [(0.57, 0.98), (0.39, 0.55), (0.23, 0.0)]],
                    [[(0.17, 0.5), (0.36, 0.515), (0.56, 0.52)]]],
        "con_pico": [[[(0.02, 0.8), (0.03, 0.97)],
                      [(0.03, 0.97), (0.3, 0.99), (0.57, 0.98)],
                      [(0.57, 0.98), (0.39, 0.55), (0.23, 0.0)]]],
    },
    "8": {
        # un solo trazo en "S" + retorno, empezando arriba a la derecha
        "s": [[[(0.48, 0.89), (0.31, 0.995), (0.11, 0.91), (0.1, 0.69), (0.3, 0.55),
                (0.5, 0.41), (0.55, 0.16), (0.36, 0.0), (0.1, 0.04), (0.05, 0.24),
                (0.22, 0.46), (0.42, 0.62), (0.5, 0.82), (0.38, 0.985), (0.27, 0.96)]]],
    },
    "9": {
        # óvalo antihorario, sube a cerrar y cola recta
        "recta": [[[(0.5, 0.84), (0.36, 0.98), (0.14, 0.93), (0.05, 0.74), (0.14, 0.56),
                    (0.34, 0.51), (0.5, 0.65), (0.53, 0.9)],
                   [(0.53, 0.9), (0.5, 0.45), (0.46, 0.0)]]],
        "sin_esquina": [[[(0.5, 0.84), (0.36, 0.98), (0.14, 0.93), (0.05, 0.74), (0.14, 0.56),
                          (0.34, 0.51), (0.5, 0.63), (0.53, 0.78), (0.51, 0.45),
                          (0.47, 0.0)]]],
    },
}


def catmull_rom(P, n=26):
    """Spline Catmull-Rom centrípeta (alpha=0.5) que pasa por los puntos P."""
    P = np.asarray(P, float)
    if len(P) == 2:
        t = np.linspace(0, 1, n)[:, None]
        return P[0] * (1 - t) + P[1] * t
    ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1:i + 3]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-6) ** 0.5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** 0.5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** 0.5
        last = i == len(ext) - 3
        t = np.linspace(t1, t2, n, endpoint=last)[:, None]
        A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
        B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
        out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    return np.vstack(out)


# =============================================================================
# 2. PERFIL DE ESCRITOR
# =============================================================================
@dataclass
class Writer:
    name: str
    seed: int
    slant_deg: float = 8.0        # inclinación (+ = a la derecha)
    height_mm: float = 6.8        # altura de cifra
    wratio: float = 1.0           # multiplica el ancho de los glifos
    spacing: float = 0.12         # separación entre cifras (unid. de altura)
    tilt_deg: float = -1.0        # tilt de la línea base (+ = sube a la derecha)
    pressure: float = 0.65        # presión media (0..1)
    speed: float = 1.0            # velocidad relativa
    pen_mm: float = 0.40          # ancho nominal de la línea
    ink_rgb: tuple = (30, 45, 140)
    ink_dens: float = 1.0         # carga de tinta del bolígrafo
    jitter: float = 1.0           # cuánto varía entre instancias
    style_amp: float = 0.03       # deformación "de estilo" fija por dígito
    skip_rate: float = 0.5        # saltos de tinta por mm a velocidad máxima
    skip_dir_deg: float = 60.0    # dirección de avance donde más salta (y arriba)
    blob_prob: float = 0.35       # prob. de gota al inicio del trazo
    tremor_mm: float = 0.010
    fatigue: float = 1.0
    allo: dict = field(default_factory=dict)  # dígito -> alófono preferido
    consistency: float = 0.9


def default_writers():
    """Tres personas distintas. A = el de la hoja principal."""
    A = Writer("A — inclinado medio, 1 con gancho largo, 4 abierto", 11,
               slant_deg=9, height_mm=6.9, wratio=1.0, spacing=0.24, tilt_deg=-1.2,
               pressure=0.62, speed=1.0, pen_mm=0.38,
               allo={"0": "cerrado", "1": "gancho", "2": "esquina", "3": "curvo", "4": "abierto",
                     "7": "simple", "9": "recta"})
    B = Writer("B — erguido, grande, presión fuerte, 7 cruzado, 4 cerrado", 22,
               slant_deg=1.5, height_mm=7.7, wratio=1.12, spacing=0.28, tilt_deg=0.8,
               pressure=0.82, speed=0.8, pen_mm=0.45, ink_rgb=(26, 38, 128), ink_dens=1.08,
               jitter=0.8, skip_rate=0.25, blob_prob=0.5,
               allo={"0": "abierto", "1": "gancho_corto", "2": "redondo", "3": "curvo",
                     "4": "cerrado", "7": "cruzado", "9": "recta"})
    C = Writer("C — rápido, muy inclinado, pequeño, presión ligera", 33,
               slant_deg=17, height_mm=6.1, wratio=0.9, spacing=0.2, tilt_deg=-2.5,
               pressure=0.5, speed=1.3, pen_mm=0.35, ink_rgb=(38, 55, 150), ink_dens=0.92,
               jitter=1.3, skip_rate=0.9, blob_prob=0.2, tremor_mm=0.006,
               allo={"0": "abierto", "1": "gancho_corto", "2": "redondo", "3": "techo_plano",
                     "4": "abierto", "7": "con_pico", "9": "sin_esquina"})
    return A, B, C


def choose_allo(W, d, rng):
    opts = list(G[d].keys())
    pref = W.allo.get(d, opts[0])
    if len(opts) == 1 or rng.random() < W.consistency:
        return pref
    return opts[rng.integers(len(opts))]


def perturb_stroke(stroke, amp, rng, corr=1.0):
    """Ruido correlacionado a lo largo de los puntos de control de un trazo.
    Las esquinas compartidas entre piezas se mueven juntas."""
    flat = [stroke[0][0]]
    bounds = []
    for pc in stroke:
        flat.extend(pc[1:])
        bounds.append(len(flat) - 1)
    flat = np.array(flat, float)
    n = len(flat)
    nx = smooth_noise(n, corr, rng) * amp
    ny = smooth_noise(n, corr, rng) * amp
    flat = flat + np.stack([nx, ny], 1)
    out, start = [], 0
    for b in bounds:
        out.append(flat[start:b + 1].copy())
        start = b
    return out


def style_offsets(W, d, allo):
    """Deformación persistente del escritor para cada (dígito, alófono)."""
    r = rng_for("style", W.seed, d, allo)
    strokes = [[np.array(p, float) for p in st] for st in G[d][allo]]
    out = [perturb_stroke(st, W.style_amp, r, corr=1.2) for st in strokes]
    # proporciones propias de la persona para ese dígito
    sx = 1 + r.normal(0, 0.06)
    sy_top = r.normal(0, 0.04)  # panza superior más alta/baja
    res = []
    for st in out:
        res.append([np.column_stack([p[:, 0] * sx, p[:, 1] + sy_top * np.sin(np.pi * p[:, 1])])
                    for p in st])
    return res


def writer_mood(W, n=400):
    """'Humor' del día a lo largo del expediente: deriva lenta y suave."""
    r = rng_for("mood", W.seed)
    return {"size": smooth_noise(n, 12, r) * 0.025,
            "slant": smooth_noise(n, 12, r) * 1.3,
            "speed": smooth_noise(n, 12, r) * 0.06}


# =============================================================================
# 3. VARIACIÓN POR INSTANCIA + composición del número
# =============================================================================
def deform_instance(strokes, rng, J):
    """Afín aleatoria + campo de deformación suave + ruido correlacionado."""
    A = np.array([[1 + rng.normal(0, 0.045 * J), rng.normal(0, 0.035 * J)],
                  [rng.normal(0, 0.025 * J), 1 + rng.normal(0, 0.035 * J)]])
    c = np.array([0.28, 0.5])
    waves = []
    for _ in range(2):
        ang = rng.uniform(0, 2 * np.pi)
        waves.append((rng.normal(0, 0.018 * J), rng.uniform(1.5, 4.0),
                      np.array([np.cos(ang), np.sin(ang)]),
                      rng.uniform(0, 2 * np.pi), rng.uniform(0, 2 * np.pi)))
    out = []
    for st in strokes:
        st2 = perturb_stroke(st, 0.011 * J, rng, corr=1.0)
        new = []
        for p in st2:
            q = (p - c) @ A.T + c
            for amp, f, dv, ph, ang2 in waves:
                k = np.array([np.cos(ang2), np.sin(ang2)])
                q = q + amp * np.sin(f * (p @ k) * np.pi + ph)[:, None] * dv
            new.append(q)
        out.append(new)
    return out


def rot(p, ang_deg, center=(0, 0)):
    a = math.radians(ang_deg)
    R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    return (p - center) @ R.T + center


def build_number(text, W, folio, total):
    """Devuelve lista de trazos en mm (y hacia ABAJO, origen = inicio de la línea
    base del número) con esquinas marcadas, + parámetros dinámicos de la página."""
    rng = rng_for("num", W.seed, folio)
    mood = writer_mood(W)
    f = (folio - 1) / max(total - 1, 1) * W.fatigue        # 0 → 1: cansancio
    mi = folio % 400
    slant = W.slant_deg + 4.0 * f + mood["slant"][mi]
    height = W.height_mm * (1 - 0.07 * f) * (1 + mood["size"][mi])
    speed = W.speed * (1 + 0.2 * f + mood["speed"][mi])
    J = W.jitter * (1 + 0.35 * f)
    sh = math.tan(math.radians(slant))

    base = 0.0
    digit_strokes = []
    prev_pts = None          # puntos (ya inclinados) de la cifra anterior
    for d in text:
        allo = choose_allo(W, d, rng)
        st = style_offsets(W, d, allo)
        st = deform_instance(st, rng, J)
        wx = W.wratio * (1 + rng.normal(0, 0.035 * J))
        st = [[np.column_stack([p[:, 0] * wx, p[:, 1]]) for p in s] for s in st]
        allp = np.vstack([p for s in st for p in s])
        xmin = allp[:, 0].min()
        sd = 1 + rng.normal(0, 0.035 * J)
        rd = rng.normal(0, 1.6 * J)
        base += rng.normal(0, 0.025 * J)
        new = []
        for s in st:
            ns = []
            for p in s:
                q = np.column_stack([(p[:, 0] - xmin) * sd, p[:, 1] * sd])
                q[:, 0] += q[:, 1] * sh                      # inclinación (shear)
                q = rot(q, rd, center=(0.3 * sd, 0))          # rotación propia
                q[:, 1] += base
                ns.append(q)
            new.append(ns)
        # Espaciado VISUAL (como lo hace una persona): se mide el hueco
        # horizontal mínimo entre la cifra anterior y la nueva, por franjas de
        # altura, sobre las curvas ya inclinadas.
        cur = np.vstack([catmull_rom(p, 8) for s in new for p in s])
        gap = W.spacing + rng.normal(0, 0.035 * J)
        if rng.random() < 0.12:                               # casi se tocan
            gap = rng.uniform(0.1, 0.14)   # (centro a centro; con el ancho de tinta casi tocan)
        if prev_pts is None:
            shift = 0.0
        else:
            best = None
            for y0 in np.arange(-0.15, 1.15, 0.08):
                a = prev_pts[(prev_pts[:, 1] >= y0) & (prev_pts[:, 1] < y0 + 0.16)]
                b = cur[(cur[:, 1] >= y0) & (cur[:, 1] < y0 + 0.16)]
                if len(a) and len(b):
                    dlt = b[:, 0].min() - a[:, 0].max()
                    best = dlt if best is None else min(best, dlt)
            if best is None:
                best = cur[:, 0].min() - prev_pts[:, 0].max()
            shift = gap - best
            # nunca más atrás que el inicio de la cifra anterior
            shift = max(shift, prev_pts[:, 0].min() + 0.25 - cur[:, 0].min())
        new = [[q + (shift, 0) for q in s] for s in new]
        prev_pts = cur + (shift, 0)
        digit_strokes.append(new)

    tilt = W.tilt_deg + rng.normal(0, 1.0 * J)
    strokes = []
    for ds_ in digit_strokes:
        for s in ds_:
            pts, corners = [], []
            for k, p in enumerate(s):
                p = rot(p, tilt) * height                    # a mm
                p[:, 1] = -p[:, 1]                           # y hacia abajo
                c = catmull_rom(p, n=30)
                if k > 0:
                    corners.append(sum(len(x) for x in pts) - 1)
                    c = c[1:]
                pts.append(c)
            P = np.vstack(pts)
            # "rabito" de salida: al levantar, la punta sigue moviéndose y deja
            # un ganchito curvo y tenue (más frecuente en escritores rápidos)
            if rng.random() < 0.25 + 0.2 * (speed - 1):
                tdir = P[-1] - P[-4]
                tdir /= np.linalg.norm(tdir) + 1e-9
                ang = math.radians(rng.choice([-1, 1]) * rng.uniform(25, 60))
                L = rng.uniform(0.15, 0.35)
                k = np.linspace(0, 1, 8)[1:, None]
                dir2 = np.array([tdir[0] * math.cos(ang) - tdir[1] * math.sin(ang),
                                 tdir[0] * math.sin(ang) + tdir[1] * math.cos(ang)])
                # arco cuadrático: empieza tangente y termina girado
                P = np.vstack([P, P[-1] + L * (k * (1 - k) * tdir + k * k * dir2)])
            strokes.append({"pts": P, "corners": corners})
    return strokes, dict(speed=speed, f=f, height=height, slant=slant)


# =============================================================================
# 4. CINEMÁTICA  +  5. MODELO DE BOLÍGRAFO (atributos a lo largo del trazo)
# =============================================================================
def resample(pts, corners, ds=DS):
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    keep = np.concatenate([[True], seg > 1e-9])
    idx_map = np.cumsum(keep) - 1
    pts = pts[keep]
    corners = sorted(set(int(idx_map[c]) for c in corners))
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(int(s[-1] / ds) + 1, 3)
    si = np.linspace(0, s[-1], n)
    out = np.column_stack([np.interp(si, s, pts[:, 0]), np.interp(si, s, pts[:, 1])])
    cs = [s[c] for c in corners]
    return out, si, cs


def pen_physics(stroke, W, dyn, rng):
    """Calcula para cada muestra: posición, tangente, velocidad, presión,
    ancho (mm), densidad de tinta, máscara de saltos, cantidad de grano."""
    pts, s, cs = resample(stroke["pts"], stroke["corners"])
    n = len(pts)
    L = s[-1]
    # temblor fisiológico: offset normal suave
    tg = np.gradient(pts, axis=0)
    tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-12
    nrm = np.column_stack([-tg[:, 1], tg[:, 0]])
    pts = pts + nrm * (smooth_noise(n, 0.5 / DS, rng) * W.tremor_mm)[:, None]
    # suaviza un poco (las esquinas reales están algo redondeadas)
    pts = ndimage.gaussian_filter1d(pts, 0.035 / DS, axis=0, mode="nearest")
    tg = np.gradient(pts, axis=0)
    tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-12
    ang = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = np.gradient(ang) / DS                               # curvatura con signo (1/mm)
    kap_s = ndimage.gaussian_filter1d(kap, 0.08 / DS)

    # --- velocidad: campana por pieza (mínimo-jerk simplificado) x ley 2/3 ---
    bnds = [0.0] + list(cs) + [L]
    floor = [0.35] + [0.10] * len(cs) + [0.6]   # inicio en vuelo, esquinas lentas, despegue en vuelo
    bell = np.zeros(n)
    for i in range(len(bnds) - 1):
        a, b = bnds[i], bnds[i + 1]
        m = (s >= a) & (s <= b)
        u = (s[m] - a) / max(b - a, 1e-6)
        fl = floor[i] * (1 - u) + floor[i + 1] * u
        # min-jerk: v ∝ 30u²(1-u)² (normalizado a 1 en el pico)
        mj = 16 * u * u * (1 - u) * (1 - u)
        # piezas cortas no alcanzan velocidad máxima
        reach = min(1.0, (b - a) / 2.5) ** 0.5
        bell[m] = fl + (reach - fl * reach) * mj ** 0.6
    vcurv = (1 + np.abs(kap_s) * 1.4) ** (-1 / 3)               # ley de potencia 2/3
    v = ndimage.gaussian_filter1d(bell * vcurv, 0.15 / DS)
    v = np.clip(v * dyn["speed"] * 0.95, 0.03, 1.25)           # velocidad normalizada
    vmax_mm_s = 70.0
    t = np.concatenate([[0], np.cumsum(DS / (v[1:] * vmax_mm_s))])  # tiempos (s)

    # --- presión ---
    down = np.clip(tg[:, 1], 0, 1)                             # bajar = más presión
    p = W.pressure * (1 + 0.12 * smooth_noise(n, 0.8 / DS, rng)) + 0.1 * down - 0.05
    td = rng.uniform(0.08, 0.2)
    p *= 0.55 + 0.45 * smoothstep(0, td, s)                    # apoyo
    lo = rng.uniform(0.2, 0.55) * (0.7 + 0.5 * dyn["speed"])   # despegue (cola)
    tail = smoothstep(L, L - lo, s)                            # 1 → 0 al final
    p *= 0.4 + 0.6 * tail
    p = np.clip(p, 0.03, 1.1)

    # --- ancho y densidad de tinta ---
    vv = np.clip(v, 0, 1)
    width = W.pen_mm * (0.74 + 0.36 * p) * (1.07 - 0.22 * vv)
    width *= 0.55 + 0.45 * smoothstep(L, L - lo * 0.8, s)       # cola afinada
    flow = 1 + 0.08 * smooth_noise(n, 1.5 / DS, rng)           # flujo irregular
    dens = W.ink_dens * (0.42 + 0.72 * p) * (1.2 - 0.45 * vv) * flow
    # gota/acumulación al inicio (o arranque seco)
    r = rng.random()
    if r < W.blob_prob:
        bl = rng.uniform(0.12, 0.3)
        bump = np.exp(-0.5 * (s / (bl * 0.6)) ** 2)
        width *= 1 + rng.uniform(0.15, 0.4) * bump
        dens *= 1 + rng.uniform(0.3, 0.7) * bump
    elif r < W.blob_prob + 0.15:
        dens *= 0.45 + 0.55 * smoothstep(0, rng.uniform(0.2, 0.5), s)

    # --- saltos de tinta: hazard ∝ v², más en una dirección y sentido de giro ---
    sd = np.radians(W.skip_dir_deg)
    skipdir = np.array([math.cos(sd), -math.sin(sd)])          # y abajo => -sin
    dirf = 1 + 1.2 * np.clip(tg @ skipdir, 0, 1) + 0.6 * (kap_s > 0.3)
    hz = W.skip_rate * vv ** 2 * dirf * (1.2 - p)
    gap = np.ones(n)
    gapc = np.zeros(n)            # centro lateral del salto (-1..1 del ancho)
    gapw = np.full(n, 0.5)        # ancho lateral del salto
    i = int(0.2 / DS)
    while i < n - int(0.15 / DS):
        if rng.random() < hz[i] * DS:
            gl = int(rng.uniform(0.08, 0.45) / DS)
            depth = rng.uniform(0.0, 0.45)
            gap[i:i + gl] = np.minimum(gap[i:i + gl], depth)
            # deriva lateral suave dentro del salto (rayas oblicuas finas)
            c0 = rng.uniform(-0.5, 0.5)
            gapc[i:i + gl] = c0 + np.linspace(0, rng.normal(0, 0.4), len(gapc[i:i + gl]))
            gapw[i:i + gl] = rng.uniform(0.18, 0.6)
            i += gl + int(0.3 / DS)
        i += 1
    gap = ndimage.gaussian_filter1d(gap, 0.03 / DS)

    # grano: cuánto se notan los valles del papel (rápido / poca presión → más)
    grain = np.clip(0.18 + 0.6 * vv - 0.55 * (p - 0.5), 0.05, 0.85)
    # estrías del bolígrafo: más visibles rápido
    stri = np.clip(0.06 + 0.22 * vv, 0, 0.35)
    return dict(pts=pts, tg=tg, s=s, v=v, t=t, p=p, width=width, dens=dens,
                gap=gap, gapc=gapc, gapw=gapw, grain=grain, stri=stri, L=L, corners=cs)


# =============================================================================
# 5b. RASTERIZACIÓN (supersampling 4x, EDT por trozos, Beer-Lambert)
# =============================================================================
def ink_k(rgb):
    """Coeficientes de absorción por canal: densidad 1 => color base sobre blanco."""
    return -np.log(np.clip(np.array(rgb, float) / 255.0, 1e-3, 1))


def rasterize(phys_list, origin_px, size_px, rng):
    """Devuelve transmitancia RGB (h, w, 3) a 1x de la tinta en la región."""
    ox, oy = origin_px
    w, h = size_px
    H, Wd = h * SS, w * SS
    D = np.zeros((H, Wd), np.float32)
    # grano fino del papel a 4x (picos = valles donde la bolita no deposita)
    gz = ndimage.gaussian_filter(rng.normal(size=(H, Wd)).astype(np.float32), 0.75)
    gz /= gz.std()
    gz2 = ndimage.gaussian_filter(rng.normal(size=(H, Wd)).astype(np.float32), 3.0)
    gz2 /= gz2.std()
    Gm = smoothstep(0.9, 2.2, gz + 0.3 * gz2).astype(np.float32)
    aa = 1.1
    for ph in phys_list:
        P = ph["pts"] * MM * SS - np.array([ox * SS, oy * SS])   # a px 4x en región
        T = ph["tg"]
        halfw = ph["width"] * MM * SS / 2
        n = len(P)
        # perfil lateral de estrías (aleatorio por trazo)
        lat_noise = ndimage.gaussian_filter1d(rng.random(200), 1.3)
        lat_noise = (lat_noise - lat_noise.min()) / (np.ptp(lat_noise) + 1e-9)
        chunk = int(1.1 / DS)
        starts = list(range(0, n - 1, chunk))
        for ci, a in enumerate(starts):
            b = min(a + chunk, n - 1)
            idx = np.arange(a, b + 1)
            Pc = P[idx]
            m = int(math.ceil(halfw[idx].max() + 3))
            x0 = int(math.floor(Pc[:, 0].min())) - m
            y0 = int(math.floor(Pc[:, 1].min())) - m
            x1 = int(math.ceil(Pc[:, 0].max())) + m + 1
            y1 = int(math.ceil(Pc[:, 1].max())) + m + 1
            x0c, y0c, x1c, y1c = max(x0, 0), max(y0, 0), min(x1, Wd), min(y1, H)
            if x1c <= x0c or y1c <= y0c:
                continue
            gh, gw = y1 - y0, x1 - x0
            idimg = np.full((gh, gw), -1, np.int32)
            ix = np.clip(np.floor(Pc[:, 0] - x0).astype(int), 0, gw - 1)
            iy = np.clip(np.floor(Pc[:, 1] - y0).astype(int), 0, gh - 1)
            idimg[iy, ix] = np.arange(len(idx))
            _, inds = ndimage.distance_transform_edt(idimg < 0, return_indices=True)
            near = idimg[inds[0], inds[1]]
            # recorta a la región visible
            sy, sx = slice(y0c - y0, y1c - y0), slice(x0c - x0, x1c - x0)
            near = near[sy, sx]
            gi = idx[near]
            YY, XX = np.mgrid[y0c:y1c, x0c:x1c]
            vx = XX + 0.5 - P[gi, 0]
            vy = YY + 0.5 - P[gi, 1]
            along = vx * T[gi, 0] + vy * T[gi, 1]
            lat = T[gi, 0] * vy - T[gi, 1] * vx
            d = np.hypot(vx, vy)
            hw = halfw[gi]
            cov = np.clip((hw - d) / aa + 0.5, 0, 1)
            # uniones entre trozos: cada píxel pertenece a UN solo trozo, según
            # la longitud de arco de su proyección sobre el trazo
            sproj = ph["s"][gi] + along / (MM * SS)
            if ci > 0:
                cov[sproj < ph["s"][a]] = 0
            if b < n - 1:
                cov[sproj >= ph["s"][b]] = 0
            r = np.clip(d / np.maximum(hw, 1e-3), 0, 1)
            edge = 0.84 + 0.26 * np.exp(-((r - 0.78) / 0.17) ** 2)   # surco: bordes oscuros
            li = np.clip((lat / np.maximum(hw, 1e-3) + 1) * 0.5 * 40 + ph["s"][gi] * 3, 0, 199)
            stri = 1 - ph["stri"][gi] * np.interp(li, np.arange(200), lat_noise)
            gr = 1 - ph["grain"][gi] * Gm[y0c:y1c, x0c:x1c]
            # salto de tinta: afecta una franja lateral (la bolita deja de
            # entintar en parte de su ancho), no corta el trazo de borde a borde
            latn = lat / np.maximum(hw, 1e-3)
            band = np.exp(-0.5 * ((latn - ph["gapc"][gi]) / ph["gapw"][gi]) ** 2)
            gp = 1 - (1 - ph["gap"][gi]) * band
            D[y0c:y1c, x0c:x1c] += (cov * ph["dens"][gi] * gp * edge * stri * gr).astype(np.float32)
    # leve difusión de la tinta en las fibras del papel (~0.015 mm)
    return ndimage.gaussian_filter(D, 0.7)


def transmittance(D, rgb):
    k = ink_k(rgb)
    T = np.exp(-D[..., None] * k[None, None, :])
    h, w = D.shape[0] // SS, D.shape[1] // SS
    return T.reshape(h, SS, w, SS, 3).mean(axis=(1, 3))


def render_folio(folio, W, total, place):
    """Construye y rasteriza un folio. place=(x_derecha_px, baseline_px) en la celda.
    Devuelve (T 1x, (x0,y0) en celda, lista phys en px de celda)."""
    strokes, dyn = build_number(str(folio), W, folio, total)
    rng = rng_for("ink", W.seed, folio)
    phys = [pen_physics(st, W, dyn, rng) for st in strokes]
    allp = np.vstack([p["pts"] for p in phys])
    xr, yb = place
    # mm -> px celda: el borde derecho del número queda en xr
    shift = np.array([xr / MM - allp[:, 0].max(), yb / MM])
    for p in phys:
        p["pts"] = p["pts"] + shift
    allp = np.vstack([p["pts"] for p in phys]) * MM
    x0 = int(math.floor(allp[:, 0].min())) - 8
    y0 = int(math.floor(allp[:, 1].min())) - 8
    x1 = int(math.ceil(allp[:, 0].max())) + 8
    y1 = int(math.ceil(allp[:, 1].max())) + 8
    D = rasterize(phys, (x0, y0), (x1 - x0, y1 - y0), rng)
    # leve variación del color de la tinta por página
    rgb = np.array(W.ink_rgb, float) * (1 + rng.normal(0, 0.03, 3))
    return transmittance(D, rgb), (x0, y0), phys, rgb


# =============================================================================
# FONDOS: papel escaneado y papel blanco con texto impreso tenue
# =============================================================================
WORDS = ("de la que el en los se del las por un para con una su al lo como más pero sus "
         "expediente resolución artículo administrativo mediante conforme presente señor "
         "gerencia solicitud trámite informe técnico documento procedimiento plazo días "
         "hábiles notificación recurso apelación según establecido numeral inciso ley "
         "general disposición dispuesto oficio vistos considerando respectivo legal "
         "efectos administrado pago derecho cuenta registro firma sello fecha año "
         "municipal provincial distrito obra licencia edificación sub").split()


def _font(name, size):
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.load_default(size=size)


def text_layer(w, h, rng):
    """Capa (0..1, 1 = negro) con líneas de texto impreso cortadas a la izquierda
    (estamos viendo la esquina superior derecha de una página)."""
    img = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(img)
    layout = rng.integers(4)
    body = _font("times.ttf", int(rng.uniform(38, 44)))
    lh = int(body.size * rng.uniform(1.3, 1.5))
    x_end = int(rng.uniform(230, 360))       # margen derecho de la página

    def line(y, x_end_, font, just=True):
        x = -rng.uniform(0, 200)
        words = []
        while True:
            wd = WORDS[rng.integers(len(WORDS))]
            wl = dr.textlength(wd + " ", font=font)
            if x + wl > x_end_ + 5:
                break
            words.append((x, wd))
            x += wl
        if just and words:   # justificado: estira espacios hasta el margen
            extra = (x_end_ - x) / max(len(words) - 1, 1)
            words = [(xx + i * extra, wd) for i, (xx, wd) in enumerate(words)]
        for xx, wd in words:
            dr.text((xx, y), wd, fill=255, font=font)

    if layout in (0, 3):     # membrete arriba
        hf = _font("timesbd.ttf" if layout == 0 else "arialbd.ttf", int(rng.uniform(30, 36)))
        yh = int(rng.uniform(25, 60))
        line(yh, int(rng.uniform(220, 330)), hf, just=False)
        if layout == 0:
            dr.line([(0, yh + 50), (int(rng.uniform(260, 340)), yh + 50)], fill=200, width=3)
    y = int(rng.uniform(210, 270)) if layout != 1 else int(rng.uniform(150, 190))
    if layout == 2:          # tabla
        y = int(rng.uniform(220, 260))
        xs = [0, int(rng.uniform(120, 180)), int(rng.uniform(260, 330))]
        for k in range(4):
            yy = y + k * 55
            dr.line([(0, yy), (xs[-1] + 40, yy)], fill=210, width=3)
            for xx in xs[1:]:
                pass
        for xx in xs[1:] + [xs[-1] + 40]:
            dr.line([(xx, y), (xx, y + 165)], fill=210, width=3)
        for k in range(3):
            line(y + k * 55 + 10, xs[1] - 10, body, just=False)
        y += 200
    while y < h + lh:
        line(y, x_end, body)
        y += lh
    a = np.asarray(img, np.float32) / 255.0
    return ndimage.gaussian_filter(a, 0.6)


def paper_scanned(w, h, rng):
    base = np.array([243, 240, 232], float) + rng.normal(0, 2.0) + rng.normal(0, 0.6, 3)
    low = ndimage.zoom(ndimage.gaussian_filter(rng.normal(size=(h // 10 + 2, w // 10 + 2)), 3),
                       10, order=1)[:h, :w]
    low = low / (low.std() + 1e-9) * 2.2
    fine = rng.normal(0, 1.8, (h, w)) + ndimage.gaussian_filter(rng.normal(0, 1, (h, w)), 1.0) * 4
    img = base[None, None, :] + (low + fine)[..., None]
    # fibras / motas muy tenues
    for _ in range(rng.integers(2, 6)):
        y, x = rng.integers(h), rng.integers(w)
        r = rng.uniform(0.6, 1.4)
        yy, xx = np.ogrid[:h, :w]
        img -= (np.exp(-((yy - y) ** 2 + (xx - x) ** 2) / (2 * r * r)) * rng.uniform(10, 40))[..., None]
    return img


def scan_degrade(img, rng):
    """Rotación leve del escaneo, desenfoque óptico, ruido y JPEG."""
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    ang = rng.normal(0, 0.35)
    fill = tuple(int(v) for v in np.median(img.reshape(-1, 3), axis=0))
    pil = pil.rotate(ang, resample=Image.BICUBIC, fillcolor=fill)
    a = np.asarray(pil, np.float32)
    a = ndimage.gaussian_filter(a, (0.55, 0.55, 0))
    a = a + rng.normal(0, 1.6, a.shape[:2])[..., None]
    a = 255 * (np.clip(a, 0, 255) / 255) ** 1.04   # curva tonal del escáner
    buf = io.BytesIO()
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(buf, "JPEG", quality=86)
    return np.asarray(Image.open(buf).convert("RGB"), np.float32)


def make_cell(folio, W, total, mode, cw=CELL_W, ch=CELL_H):
    """Una celda = esquina superior derecha de la página 'folio'."""
    pr = rng_for("page", folio)                         # la página (no el escritor)
    wr = rng_for("place", W.seed, folio)                # dónde escribe la persona
    txt = text_layer(cw, ch, pr)
    if mode == "scan":
        paper = paper_scanned(cw, ch, pr)
        paper = paper * (1 - 0.58 * txt)[..., None]
    else:
        paper = np.full((ch, cw, 3), 255.0)
        paper = paper * (1 - 0.6 * txt)[..., None]
    place = (cw - wr.uniform(70, 130), wr.uniform(105, 150))
    T, (x0, y0), phys, rgb = render_folio(folio, W, total, place)
    h, w = T.shape[:2]
    # recorta si se sale de la celda
    ys, xs = max(y0, 0), max(x0, 0)
    ye, xe = min(y0 + h, ch), min(x0 + w, cw)
    paper[ys:ye, xs:xe] *= T[ys - y0:ye - y0, xs - x0:xe - x0]   # mezcla multiplicativa
    if mode == "scan":
        paper = scan_degrade(paper, pr)
    bbox = (x0, y0, x0 + w, y0 + h)
    return np.clip(paper, 0, 255).astype(np.uint8), bbox, phys, rgb, T


def grid(images, cols, gap=6, bg=(90, 90, 90)):
    h, w = images[0].shape[:2]
    rows = (len(images) + cols - 1) // cols
    out = np.full((rows * h + (rows + 1) * gap, cols * w + (cols + 1) * gap, 3), bg, np.uint8)
    for i, im in enumerate(images):
        r, c = divmod(i, cols)
        y, x = gap + r * (h + gap), gap + c * (w + gap)
        out[y:y + im.shape[0], x:x + im.shape[1]] = im
    return out


def crop_around(img, bbox, cw, chh):
    x0, y0, x1, y1 = bbox
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    X0 = int(np.clip(cx - cw // 2, 0, img.shape[1] - cw))
    Y0 = int(np.clip(cy - chh // 2, 0, img.shape[0] - chh))
    return img[Y0:Y0 + chh, X0:X0 + cw]


def label(img, text, size=28, color=(20, 20, 20), bg=(235, 235, 235)):
    pil = Image.fromarray(img)
    W_, H_ = pil.size
    out = Image.new("RGB", (W_, H_ + size + 16), bg)
    out.paste(pil, (0, size + 16))
    ImageDraw.Draw(out).text((10, 6), text, fill=color, font=_font("arial.ttf", size))
    return np.asarray(out)


# =============================================================================
# 6. SVG VECTORIAL: contornos rellenos por segmento (color = opacidad equivalente)
# =============================================================================
def svg_folio(phys, rgb, step=4, seg_len=8, dx=0.0, dy=0.0, prec=1):
    """Cada trazo -> polígonos (lado izq + lado der invertido) por segmentos de
    ~seg_len*step*DS mm. Densidad -> color Beer-Lambert sobre blanco; el grupo usa
    mix-blend-mode:multiply para mezclar con el papel como la tinta real."""
    k = ink_k(rgb)
    parts = []
    fmt = f"{{:.{prec}f}}"
    for ph in phys:
        idx = np.arange(0, len(ph["pts"]), step)
        if idx[-1] != len(ph["pts"]) - 1:
            idx = np.append(idx, len(ph["pts"]) - 1)
        P = ph["pts"][idx] * MM + (dx, dy)
        Tg = ph["tg"][idx]
        Nn = np.column_stack([-Tg[:, 1], Tg[:, 0]])
        hw = (ph["width"][idx] * MM / 2)[:, None]
        Lft, Rgt = P + Nn * hw, P - Nn * hw
        Dd = ph["dens"][idx] * (1 - 0.6 * (1 - ph["gap"][idx])) * 0.93
        for a in range(0, len(idx) - 1, seg_len):
            b = min(a + seg_len + 1, len(idx) - 1)       # +1: solapa 1 muestra (sin costuras)
            dm = float(Dd[a:b + 1].mean())
            col = 255 * np.exp(-dm * k)
            poly = np.vstack([Lft[a:b + 1], Rgt[a:b + 1][::-1]])
            d = "M" + " ".join(fmt.format(x) + "," + fmt.format(y) for x, y in poly) + "Z"
            parts.append(f'<path d="{d}" fill="rgb({col[0]:.0f},{col[1]:.0f},{col[2]:.0f})"/>')
        # tapa redonda al inicio (gota) en el color del primer segmento
        c0 = 255 * np.exp(-float(Dd[:3].mean()) * k)
        parts.append(f'<circle cx="{P[0,0]:.{prec}f}" cy="{P[0,1]:.{prec}f}" r="{hw[0,0]:.{prec}f}" '
                     f'fill="rgb({c0[0]:.0f},{c0[1]:.0f},{c0[2]:.0f})"/>')
    return "\n".join(parts)


# =============================================================================
# MAIN
# =============================================================================
def main():
    t0 = time.time()
    A, B, C = default_writers()
    TOTAL = 150
    folios = list(range(127, 151))

    # ---- hoja.png (escaneada) y hoja-blanco.png (misma tinta, papel blanco) ----
    scan_cells, white_cells, info = [], [], {}
    for fo in folios:
        im, bbox, phys, rgb, T = make_cell(fo, A, TOTAL, "scan")
        scan_cells.append(im)
        imw, _, _, _, Tw = make_cell(fo, A, TOTAL, "white")
        white_cells.append(imw)
        info[fo] = (bbox, phys, rgb, T)
    Image.fromarray(grid(scan_cells, 4)).save(OUT / "hoja.png", optimize=True)
    Image.fromarray(grid(white_cells, 4, bg=(160, 160, 160))).save(OUT / "hoja-blanco.png", optimize=True)
    print(f"hojas listas {time.time()-t0:.1f}s")

    # ---- detalle.png: 4 folios ampliados 3x (2 escaneados + los mismos en blanco) ----
    det = []
    for fo, src in ((131, scan_cells), (144, scan_cells), (131, white_cells), (144, white_cells)):
        i = folios.index(fo)
        cr = crop_around(src[i], info[fo][0], 230, 120)
        det.append(np.asarray(Image.fromarray(cr).resize((690, 360), Image.LANCZOS)))
    det = [label(d, f"{fo} — {'escaneado' if k < 2 else 'papel blanco'} (300 dpi, ampliado 3x)")
           for k, (d, fo) in enumerate(zip(det, (131, 144, 131, 144)))]
    Image.fromarray(grid(det, 2)).save(OUT / "detalle.png", optimize=True)

    # ---- escritores.png: 3 personas x 24 folios (2 filas de 12 por persona) ----
    rows = []
    for Wr in (A, B, C):
        crops = []
        for fo in folios:
            im, bbox, *_ = make_cell(fo, Wr, TOTAL, "scan")
            crops.append(crop_around(im, bbox, 230, 125))
        g = grid(crops, 12, gap=4, bg=(200, 200, 200))
        rows.append(label(g, "Escritor " + Wr.name, size=30))
    Image.fromarray(np.vstack(rows)).save(OUT / "escritores.png", optimize=True)
    print(f"escritores listo {time.time()-t0:.1f}s")

    # ---- deriva.png: el mismo escritor A a lo largo del expediente (1..150) ----
    dr_ = []
    for fo in (1, 2, 3, 50, 51, 52, 100, 101, 102, 148, 149, 150):
        im, bbox, *_ = make_cell(fo, A, TOTAL, "white")
        dr_.append(crop_around(im, bbox, 230, 125))
    Image.fromarray(label(grid(dr_, 12, gap=4, bg=(200, 200, 200)),
                          "Deriva del escritor A: folios 1-3, 50-52, 100-102, 148-150 (cansancio: "
                          "más rápido, más inclinado, algo más pequeño)", size=26)).save(
        OUT / "deriva.png", optimize=True)

    # ---- ejemplo.svg: 3 folios vectoriales + medición de tamaños ----
    sizes = {}
    svg_parts = []
    fw, fh = 260, 150
    for j, fo in enumerate((127, 128, 129)):
        bbox, phys, rgb, T = info[fo]
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        dx, dy = j * fw + fw / 2 - cx, fh / 2 - cy
        body = svg_folio(phys, rgb, dx=dx, dy=dy)
        sizes[fo] = len(body.encode())
        svg_parts.append(f'<g style="mix-blend-mode:multiply">\n{body}\n</g>')
        # PNG raster equivalente (capa RGBA de tinta) para comparar tamaño
        Tm = T.mean(axis=2)
        alpha = np.clip(1 - Tm, 0, 1)
        colr = np.clip(255 * (1 - (1 - T) / np.maximum(alpha[..., None], 1e-3)), 0, 255)
        rgba = np.dstack([colr, alpha * 255]).astype(np.uint8)
        buf = io.BytesIO()
        Image.fromarray(rgba, "RGBA").save(buf, "PNG", optimize=True)
        sizes[f"png{fo}"] = len(buf.getvalue())
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{3*fw}" height="{fh}" '
           f'viewBox="0 0 {3*fw} {fh}">\n'
           f'<!-- 3 folios (127-129, escritor A) como contornos rellenos; 1 unidad = 1 px a 300 dpi -->\n'
           f'<rect width="100%" height="100%" fill="#f3f0e8"/>\n' + "\n".join(svg_parts) + "\n</svg>\n")
    (OUT / "ejemplo.svg").write_text(svg, encoding="utf-8")
    # versión con precisión 0.1 px y paso más largo (más liviana) para comparar
    lite = []
    for j, fo in enumerate((127, 128, 129)):
        bbox, phys, rgb, T = info[fo]
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        lite.append(len(svg_folio(phys, rgb, step=8, seg_len=5, dx=0, dy=0, prec=1).encode()))
    print("bytes por folio SVG:", {k: v for k, v in sizes.items() if not str(k).startswith("png")},
          "lite:", lite, "PNG RGBA:", {k: v for k, v in sizes.items() if str(k).startswith("png")})

    # render del SVG con Chrome headless para comparar raster vs vector
    try:
        shot = OUT / "_svg_render.png"
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                        "--force-device-scale-factor=1", f"--window-size={3*fw},{fh}",
                        f"--screenshot={shot}", (OUT / "ejemplo.svg").as_uri()],
                       check=True, capture_output=True, timeout=60)
        sv = np.asarray(Image.open(shot).convert("RGB"))
        ras = []
        for j, fo in enumerate((127, 128, 129)):
            bbox, phys, rgb, T = info[fo]
            canvas = np.full((fh, fw, 3), (243, 240, 232), float)
            cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
            X0, Y0 = int(round(fw / 2 - cx + bbox[0])), int(round(fh / 2 - cy + bbox[1]))
            h, w = T.shape[:2]
            canvas[Y0:Y0 + h, X0:X0 + w] *= T
            ras.append(canvas.astype(np.uint8))
        rr = np.hstack(ras)
        both = np.vstack([label(rr, "RASTER (EDT 4x, Beer-Lambert, grano/estrías)", 22),
                          label(sv[:fh, :3 * fw], "VECTOR SVG (contornos por segmento, Chrome)", 22)])
        big = Image.fromarray(both).resize((both.shape[1] * 2, both.shape[0] * 2), Image.LANCZOS)
        big.save(OUT / "raster-vs-vector.png", optimize=True)
        shot.unlink(missing_ok=True)
    except Exception as e:  # Chrome no disponible: no es crítico
        print("aviso: no se pudo renderizar el SVG:", e)
    print(f"listo en {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
