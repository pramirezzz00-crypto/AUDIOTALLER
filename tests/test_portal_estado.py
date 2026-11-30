"""Estado del portal para el Inicio: conexión con Google (renovándola), sitio en línea y app de Google publicada."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app
import cloud_auth
from cloud_auth import CloudError, CredentialStore, GoogleSession
from cloud_portal import public_config, site_hash

CONFIG = dict(projectId='audiotaller-test', apiKey='AIza' + 'X' * 35, siteId='audiotaller-test-portal', producerName='Estudio')


class MemoryStore:
    def __init__(self, values=None): self.values = dict(values or {})
    def read(self): return dict(self.values)
    def write(self, values): self.values = dict(values)


class PortalStatusTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name).resolve(); app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
    def tearDown(self): self.tmp.cleanup()

    def test_check_distingue_vencida_de_sin_red(self):
        session = GoogleSession(MemoryStore(dict(client_id='x.apps.googleusercontent.com', client_secret='s', refresh_token='r')))
        with patch.object(cloud_auth, 'form_post', return_value=dict(access_token='nuevo', expires_in=3600)):
            self.assertEqual(session.check(), 'ok')
        self.assertEqual(session.store.values['access_token'], 'nuevo')
        with patch.object(cloud_auth, 'form_post', side_effect=CloudError('invalid_grant', 400, 'invalid_grant')):
            self.assertEqual(session.check(), 'vencida')   # Google vence la autorización de apps «En prueba» a los 7 días
        with patch.object(cloud_auth, 'form_post', side_effect=ValueError('sin Internet')):
            self.assertEqual(session.check(), 'sin_red')
        self.assertEqual(GoogleSession(MemoryStore()).check(), 'sin_conectar')

    def test_app_publicada_se_guarda_y_verificar_responde_sin_tokens(self):
        self.assertTrue(public_config({**CONFIG, 'oauthProduccion': 'on'})['oauthProduccion'])
        self.assertFalse(public_config(CONFIG)['oauthProduccion'])
        self.assertEqual(self.c.get('/api/portal/verificar').json['google'], 'sin_conectar')
        self.c.post('/api/portal/config', json={**CONFIG, 'oauthProduccion': True})
        with app.db_open() as db:
            saved = json.loads(db.execute('SELECT datos FROM portal_config WHERE id=1').fetchone()['datos'])
            db.execute('UPDATE portal_config SET datos=? WHERE id=1', (json.dumps(dict(saved, siteHash=site_hash(saved))),))
        with patch('cloud_portal.site_online', return_value='activo') as online:
            data = self.c.get('/api/portal/verificar').json
        online.assert_called_once_with('audiotaller-test-portal')
        self.assertEqual((data['sitio'], data['google'], data['produccion'], data['actualizado']), ('activo', 'sin_conectar', True, True))
        self.assertNotIn('token', json.dumps(data).lower())


if __name__ == '__main__':
    unittest.main()
