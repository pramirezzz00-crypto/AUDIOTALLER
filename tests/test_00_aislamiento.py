"""Red de seguridad: ninguna prueba puede tocar la biblioteca real de quien corre la suite.

unittest importa los módulos en orden alfabético: este se carga primero y, antes de que cualquier prueba
importe `app`, hace que la carpeta de datos salga de LOCALAPPDATA en todos los sistemas y la apunta a una
carpeta temporal. Antes, pruebas que solo cambiaban HOME/XDG_DATA_HOME escribían en la biblioteca real de
Windows (quedaba un artista de prueba «a1» en la base del usuario).

No se cambia HOME: en Mac el Llavero del sistema depende de esa carpeta y, con otra, las pruebas del
portal quedaban esperando al Llavero (el instalador de Mac se cortaba a los 35 minutos).
"""
import atexit
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime_paths

SANDBOX = None
if 'app' not in sys.modules:
    SANDBOX = Path(tempfile.mkdtemp(prefix='audiotaller-pruebas-'))
    os.environ['LOCALAPPDATA'] = str(SANDBOX / 'local')
    os.environ['XDG_DATA_HOME'] = str(SANDBOX / 'xdg')
    atexit.register(shutil.rmtree, SANDBOX, ignore_errors=True)
    original = runtime_paths.data_directory

    def sandboxed(platform=None, environ=None, home=None):
        # Las pruebas que piden un sistema concreto (test_platform_support) siguen usando la función real.
        if platform is None and environ is None and home is None:
            return Path(os.environ['LOCALAPPDATA']) / 'AudioTaller'
        return original(platform, environ, home)
    runtime_paths.data_directory = sandboxed


class AislamientoTest(unittest.TestCase):
    def test_la_base_de_las_pruebas_no_es_la_real(self):
        import app
        if SANDBOX is None:
            self.skipTest('app ya estaba importado antes de este módulo')
        self.assertTrue(str(app.ROOT).startswith(str(SANDBOX)), app.ROOT)


if __name__ == '__main__':
    unittest.main()
