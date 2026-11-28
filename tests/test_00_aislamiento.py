"""Red de seguridad: ninguna prueba puede tocar la biblioteca real de quien corre la suite.

unittest importa los módulos en orden alfabético: este se carga primero y, antes de que cualquier prueba
importe `app`, apunta las carpetas de datos (Windows: LOCALAPPDATA; Mac: HOME; Linux: XDG_DATA_HOME) a una
carpeta temporal. Antes, pruebas que solo cambiaban HOME/XDG_DATA_HOME escribían en la biblioteca real
de Windows (quedaba un artista de prueba «a1» en la base del usuario).
"""
import atexit
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

if 'app' not in sys.modules:
    SANDBOX = Path(tempfile.mkdtemp(prefix='audiotaller-pruebas-'))
    os.environ['LOCALAPPDATA'] = str(SANDBOX / 'local')
    os.environ['XDG_DATA_HOME'] = str(SANDBOX / 'xdg')
    if sys.platform == 'darwin':
        os.environ['HOME'] = str(SANDBOX / 'home')
    atexit.register(shutil.rmtree, SANDBOX, ignore_errors=True)
else:
    SANDBOX = None


class AislamientoTest(unittest.TestCase):
    def test_la_base_de_las_pruebas_no_es_la_real(self):
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        import app
        if SANDBOX is None:
            self.skipTest('app ya estaba importado antes de este módulo')
        self.assertTrue(str(app.ROOT).startswith(str(SANDBOX)), app.ROOT)


if __name__ == '__main__':
    unittest.main()
