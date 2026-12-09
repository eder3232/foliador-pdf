"""
Analisis de calidad de los digitos del UJI Pen Characters v2.
Imprime estadisticas: escritores, muestras, trazos por digito, puntos por trazo,
espaciado entre puntos (proxy de velocidad), puntos duplicados, tamano en mm,
y rasgos de estilo de 1, 4, 7, 9.

    python -I analisis.py datos/v2/ujipenchars2.txt
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _arranque  # noqa: F401  (habilita numpy bajo python -I)
from collections import Counter
import numpy as np
from uji_parser import cargar_digitos, quitar_duplicados

d = cargar_digitos(sys.argv[1])
print("escritores con digitos:", len(d))
muestras = [(w, c, m) for w, e in d.items() for c, ms in e.items() for m in ms]
print("muestras:", len(muestras))
print("muestras por (escritor,digito):", Counter(len(ms) for e in d.values() for ms in e.values()))
print("sitios:", Counter(m["sitio"] for _, _, m in muestras))

npts, dup, seg, alto, ancho = [], [], [], [], []
for w, c, m in muestras:
    allp = np.vstack(m["trazos"])
    alto.append(np.ptp(allp[:, 1]))
    ancho.append(np.ptp(allp[:, 0]))
    for t in m["trazos"]:
        npts.append(len(t))
        u = quitar_duplicados(t)
        dup.append(1 - len(u) / len(t))
        if len(u) > 1:
            seg.extend(np.hypot(*np.diff(u, axis=0).T))
seg = np.array(seg)
print(f"puntos por trazo: mediana {np.median(npts):.0f}, p10 {np.percentile(npts,10):.0f}, p90 {np.percentile(npts,90):.0f}")
print(f"fraccion de puntos duplicados por trazo: media {np.mean(dup):.2f}")
print(f"distancia entre puntos (mm): p10 {np.percentile(seg,10):.2f} mediana {np.median(seg):.2f} p90 {np.percentile(seg,90):.2f} max {seg.max():.2f}")
print(f"alto del digito (mm): mediana {np.median(alto):.1f}  p10 {np.percentile(alto,10):.1f} p90 {np.percentile(alto,90):.1f}")
print(f"ancho del digito (mm): mediana {np.median(ancho):.1f}")
for c in "0123456789":
    k = Counter(len(m["trazos"]) for w, cc, m in muestras if cc == c)
    print(f"  digito {c}: trazos {dict(sorted(k.items()))}")


def rasgos(c, m):
    """Heuristicas de estilo por digito."""
    tr = m["trazos"]
    P = np.vstack(tr)
    h = np.ptp(P[:, 1]) + 1e-9
    w = np.ptp(P[:, 0])
    if c == "1":
        # 'bandera': el trazo empieza a la izquierda y bastante mas abajo que el punto mas alto
        t0 = quitar_duplicados(tr[0])
        top = t0[np.argmin(t0[:, 1])]
        bandera = (top[1] - t0[0, 1]) < -0.12 * h and (t0[0, 0] < top[0] - 0.08 * h)
        base = len(tr) > 1 or (w / h > 0.45)
        return "con_bandera" if bandera else ("palo" if w / h < 0.25 else "otro"), base
    if c == "7":
        return ("con_barra" if len(tr) >= 2 else "sin_barra"), None
    if c == "4":
        return ("dos_trazos" if len(tr) >= 2 else "un_trazo"), None
    if c == "9":
        # cola recta vs curva: desviacion lateral de la mitad inferior
        t = quitar_duplicados(np.vstack(tr))
        lo = t[t[:, 1] > P[:, 1].min() + 0.55 * h]
        return ("cola_curva" if np.ptp(lo[:, 0]) > 0.35 * w else "cola_recta"), None
    return None, None


for c in "1479":
    k = Counter(rasgos(c, m)[0] for w, cc, m in muestras if cc == c)
    print(f"estilo {c}:", dict(k))
