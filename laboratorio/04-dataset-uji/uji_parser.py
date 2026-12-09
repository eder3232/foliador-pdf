"""
Parser del dataset UJI Pen Characters (v1 y v2), formato tipo UNIPEN simplificado.

Formato (ver datos/v2/uji2.names):
    // UJI: 100 units per millimetre        <- comentario de escala por sitio
    // ASCII char: 7                         <- comentario por muestra
    WORD 7 trn_UJI_W01-01                    <- caracter, conjunto_sitio_escritor-repeticion
      NUMSTROKES 2
      POINTS 9 # x y x y ...                 <- un trazo; coordenadas enteras, Y hacia abajo

Solo se guardan coordenadas X,Y (sin tiempo ni presion). El archivo se trata
como DATO NO CONFIABLE: solo se lee como texto y se valida cada numero.

Uso como libreria:  from uji_parser import cargar_digitos
Uso por consola:    python -I uji_parser.py <ruta ujipenchars2.txt>   (imprime resumen)
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _arranque  # noqa: F401  (habilita numpy bajo python -I)
import numpy as np

# Unidades de tinta por milimetro segun el sitio de captura (documentado en uji2.names).
UNIDADES_POR_MM = {"UJI": 100.0, "UPV": 152.0}
DIGITOS = "0123456789"


def cargar_digitos(ruta, solo_digitos=True):
    """
    Devuelve dict: escritor -> {caracter -> [muestra, ...]}
    muestra = {"rep": "01", "sitio": "UJI", "trazos": [np.ndarray (N,2) en mm, ...]}
    Las coordenadas se convierten a milimetros con la escala del sitio.
    """
    datos = {}
    with open(ruta, "r", encoding="utf-8", errors="replace") as f:
        lineas = f.read().splitlines()
    i, n = 0, len(lineas)
    while i < n:
        lin = lineas[i].strip()
        i += 1
        if not lin.startswith("WORD "):
            continue
        partes = lin.split()
        if len(partes) != 3:
            continue
        car, sesion = partes[1], partes[2]
        # sesion = trn_UJI_W01-01
        try:
            escritor_largo, rep = sesion.rsplit("-", 1)
            _conj, sitio, wid = escritor_largo.split("_")
        except ValueError:
            continue
        esc = UNIDADES_POR_MM.get(sitio)
        if esc is None:
            continue
        # NUMSTROKES k
        cab = lineas[i].split() if i < n else []
        i += 1
        if len(cab) != 2 or cab[0] != "NUMSTROKES" or not cab[1].isdigit():
            continue
        k = int(cab[1])
        if not (1 <= k <= 10):
            continue
        trazos = []
        for _ in range(k):
            if i >= n:
                break
            p = lineas[i].split()
            i += 1
            if len(p) < 3 or p[0] != "POINTS" or p[2] != "#":
                continue
            m = int(p[1])
            vals = p[3:]
            if m <= 0 or len(vals) != 2 * m or m > 5000:
                continue
            try:
                arr = np.array([int(v) for v in vals], dtype=np.float64).reshape(-1, 2)
            except ValueError:
                continue
            trazos.append(arr / esc)  # -> mm
        if solo_digitos and car not in DIGITOS:
            continue
        if not trazos:
            continue
        datos.setdefault(wid, {}).setdefault(car, []).append(
            {"rep": rep, "sitio": sitio, "trazos": trazos})
    return datos


def quitar_duplicados(tr):
    """Elimina puntos consecutivos identicos (el dataset tiene 'runs' de puntos repetidos)."""
    if len(tr) < 2:
        return tr
    d = np.any(np.diff(tr, axis=0) != 0, axis=1)
    return tr[np.concatenate([[True], d])]


if __name__ == "__main__":
    ruta = sys.argv[1]
    d = cargar_digitos(ruta)
    print("escritores:", len(d))
    tot = sum(len(v) for e in d.values() for v in e.values())
    print("muestras de digitos:", tot)
