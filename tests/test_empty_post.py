"""Los botones que hacen POST sin datos (Más tarde, Duplicar/Borrar presupuesto, Cancelar migración) no deben fallar."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class EmptyPostTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        root = Path(self.tmp.name)
        app.DB = root / 'test.sqlite'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_post_vacio_con_cabecera_json_no_da_400(self):
        # Así lo manda api() del navegador: Content-Type JSON y sin cuerpo.
        response = self.c.post('/api/perfil/omitir', headers={'Content-Type': 'application/json'})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertTrue(self.c.get('/api/perfil').json['perfil'].get('omitido'))

    def test_un_cuerpo_que_no_es_objeto_sigue_rechazado(self):
        response = self.c.post('/api/perfil/omitir', data='[1]', headers={'Content-Type': 'application/json'})
        self.assertEqual(response.status_code, 400)


if __name__ == '__main__':
    unittest.main()
