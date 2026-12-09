"""
Arranque para ejecutar con `python -I` (modo aislado, pedido por seguridad al leer datos
descargados). -I desactiva el site-packages de usuario, donde estan numpy/PIL/scipy en
esta maquina, y no agrega la carpeta del script. Aqui se agregan explicitamente SOLO:
  - el site-packages de usuario (paquetes instalados, confiables)
  - la carpeta de los scripts del experimento (NO la carpeta datos/)
"""
import os, site, sys
_up = site.getusersitepackages()
if _up not in sys.path:
    sys.path.append(_up)
_aqui = os.path.dirname(os.path.abspath(__file__))
if _aqui not in sys.path:
    sys.path.insert(0, _aqui)
