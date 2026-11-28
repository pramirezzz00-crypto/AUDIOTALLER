"""Formulario del artista por el portal y nombre único del sitio. Google simulado: no crea nada real."""
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
from cloud_auth import CloudError
from cloud_portal import Publisher, default_site_id, public_config

CONFIG = dict(projectId='audiotaller-portal-artis-1a2b3', apiKey='AIza' + 'X' * 35, driveApiKey='AIza' + 'Y' * 35,
              siteId='', producerName='Mi estudio', color='#55d6be')
RULES = (Path(__file__).resolve().parents[1] / 'artist_web' / 'firestore.rules').read_text(encoding='utf-8')


class FakeFirestore:
    """Guarda los documentos que AudioTaller escribe con su OAuth (que no pasa por las reglas)."""
    def __init__(self):
        self.docs = {}

    def __call__(self, publisher, url, method='GET', data=None, headers=None, raw=False):
        path = url.split('/documents/')[-1].split('?')[0] if '/documents/' in url else url
        if method == 'PATCH':
            if 'currentDocument.exists=false' in url and path in self.docs:
                raise CloudError('ya existe', 409)
            self.docs[path] = data
            return 200, {}, data
        if method == 'DELETE':
            self.docs.pop(path, None)
            return 200, {}, {}
        if path not in self.docs:
            raise CloudError('no existe', 404)
        return 200, {}, self.docs[path]


class ArtistFormsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name)
        app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
        self.aid = self.c.post('/api/artistas', json={'nombre': 'Luna Austral', 'tipo': 'Solista'}).json['id']
        self.assertEqual(self.c.post('/api/portal/config', json=CONFIG).status_code, 200)
        self.store = FakeFirestore()
        patches = [patch.object(Publisher, 'google', lambda pub, *a, **k: self.store(pub, *a, **k)),
                   patch.object(Publisher, 'ensure_site_current', lambda pub, progress: False)]
        for p in patches:
            p.start(); self.addCleanup(p.stop)

    def tearDown(self):
        self.tmp.cleanup()

    def wait(self, response):
        self.assertEqual(response.status_code, 202, response.get_data(as_text=True))
        for _ in range(100):
            job = self.c.get('/api/portal/tareas/' + response.json['id']).json
            if job['estado'] != 'trabajando':
                return job
            time.sleep(0.05)
        self.fail('La tarea no terminó')

    def test_crea_enlace_recibe_respuesta_e_importa_y_borra_del_portal(self):
        job = self.wait(self.c.post('/api/portal/formularios', json={'artista_id': self.aid, 'dias': 7}))
        self.assertEqual(job['estado'], 'completado', job)
        result = job['resultado']
        self.assertRegex(result['url'], r'^https://[a-z0-9-]+\.web\.app/f/[a-f0-9]{32}$')
        doc = self.store.docs['forms/' + result['id']]['fields']
        self.assertEqual((doc['estado']['stringValue'], doc['artistName']['stringValue']), ('pendiente', 'Luna Austral'))
        self.assertIn('timestampValue', doc['expiresAt'])
        # Todavía sin respuesta
        self.assertEqual(self.c.post(f"/api/portal/formularios/{result['id']}/buscar", json={}).json['estado'], 'pendiente')
        # El artista envía (lo que permitirían las reglas): respuesta + estado + enviadoEn
        answer = {'version': 1, 'proyecto': {'nombre': 'Luna Austral', 'genero': 'hip-hop', 'bio': 'x' * 5000, 'imagen': 'data:text/html;base64,PGI+'},
                  'personas': [{'nombre': 'Luna', 'roles': ['Intérprete', 'rol raro'], 'cuit': '20123456789'}, {'nombre': ''}],
                  'plataformas': {'spotify': 'https://open.spotify.com/artist/1'}, 'contacto': {'email': 'luna@example.com'}}
        self.store.docs['forms/' + result['id']]['fields'].update(respuesta={'stringValue': json.dumps(answer)}, estado={'stringValue': 'enviado'},
                                                                   enviadoEn={'timestampValue': '2026-11-28T12:00:00Z'})
        form = self.c.post(f"/api/portal/formularios/{result['id']}/buscar", json={}).json
        self.assertEqual(form['estado'], 'recibido')
        r = form['respuesta']
        self.assertEqual(len(r['proyecto']['bio']), 2000)            # recortado, no rechazado
        self.assertEqual(r['proyecto']['imagen'], '')               # solo imágenes JPG/PNG
        self.assertEqual([p['nombre'] for p in r['personas']], ['Luna'])
        self.assertEqual(r['plataformas']['spotify'], 'https://open.spotify.com/artist/1')
        # Importar: se borra del portal y no queda una segunda copia local de los datos personales
        self.assertEqual(self.c.post(f"/api/portal/formularios/{result['id']}/cerrar", json={'importado': True}).status_code, 200)
        self.assertNotIn('forms/' + result['id'], self.store.docs)
        listed = self.c.get('/api/portal/formularios?artista_id=' + self.aid).json
        self.assertEqual(listed[0]['estado'], 'importado')
        self.assertNotIn('respuesta', listed[0])

    def test_solo_musico_foto_precarga_resumen_e_historial(self):
        self.c.post(f'/api/artistas-rediseno/{self.aid}', json={'tipo_proyecto': 'Solista', 'relacion': 'Cliente', 'personas': [{'nombre': 'Luna', 'email': 'luna@example.com', 'roles': ['Intérprete']}]})
        job = self.wait(self.c.post('/api/portal/formularios', json={'artista_id': self.aid, 'dias': 7, 'con_proyecto': False, 'precargar': True}))
        identity = job['resultado']['id']
        doc = self.store.docs['forms/' + identity]['fields']
        self.assertFalse(doc['conProyecto']['booleanValue'])
        self.assertEqual(json.loads(doc['precarga']['stringValue'])['personas'][0]['email'], 'luna@example.com')
        summary = self.c.get('/api/portal/formularios/resumen').json
        self.assertEqual([f['artista'] for f in summary['pendientes']], ['Luna Austral'])
        foto = 'data:image/jpeg;base64,' + 'A' * 40
        answer = {'version': 2, 'personas': [{'nombre': 'Luna', 'foto': foto, 'email': 'luna@example.com'}], 'ubicacion': {'localidad': 'Neuquén'}, 'contacto': {}}
        self.store.docs['forms/' + identity]['fields'].update(respuesta={'stringValue': json.dumps(answer)}, estado={'stringValue': 'enviado'})
        self.assertEqual(self.c.post('/api/portal/formularios/buscar-todas', json={}).json, {'revisados': 1, 'nuevos': 1})
        summary = self.c.get('/api/portal/formularios/resumen').json
        self.assertEqual((len(summary['pendientes']), len(summary['recibidos'])), (0, 1))
        form = self.c.get(f'/api/portal/formularios/{identity}').json
        r = form['respuesta']
        self.assertEqual((r['con_proyecto'], r['personas'][0]['foto'], r['ubicacion']['localidad']), (False, foto, 'Neuquén'))
        self.c.post(f'/api/portal/formularios/{identity}/cerrar', json={'importado': True})
        self.assertEqual(self.c.get(f'/api/portal/formularios/{identity}').json['respuesta']['personas'][0]['nombre'], 'Luna')   # queda el registro
        listed = self.c.get('/api/portal/formularios?artista_id=' + self.aid).json[0]
        self.assertTrue(listed['tiene_respuesta']); self.assertNotIn('respuesta', listed)

    def test_vencimiento_valido_y_artista_existente(self):
        self.assertEqual(self.c.post('/api/portal/formularios', json={'artista_id': self.aid, 'dias': 99}).status_code, 400)
        self.assertIn(self.c.post('/api/portal/formularios', json={'artista_id': 'no-existe', 'dias': 7}).status_code, (400, 404))

    def test_reglas_permiten_un_solo_envio_y_nada_mas(self):
        block = RULES[RULES.index('match /forms/{formId}'):]
        self.assertIn("affectedKeys().hasOnly(['respuesta', 'estado', 'enviadoEn'])", block)
        self.assertIn("resource.data.estado == 'pendiente' && request.time < resource.data.expiresAt", block)
        self.assertIn('allow list, create, delete: if false;', block)


class SiteNameTest(unittest.TestCase):
    def test_nombres_distintos_para_proyectos_con_el_mismo_comienzo(self):
        a, b = default_site_id('audiotaller-portal-artis-1a2b3'), default_site_id('audiotaller-portal-artis-9z8y7')
        self.assertNotEqual(a, b)   # antes los dos daban «audiotaller-portal-art-portal»
        for name in (a, b, default_site_id('ab-cdef')):
            self.assertLessEqual(len(name), 30)
            public_config({**CONFIG, 'siteId': name})   # válido para Firebase
        self.assertEqual(public_config(CONFIG)['siteId'], a)

    def test_si_otro_proyecto_tiene_el_nombre_se_elige_otro_y_se_guarda(self):
        tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent); self.addCleanup(tmp.cleanup)
        app.DB = Path(tmp.name) / 'db.sqlite3'; app.LIBRARY = Path(tmp.name) / 'Artistas'
        client = app.app.test_client()
        client.post('/api/portal/config', json=CONFIG)
        with app.db_open() as db:
            config = json.loads(db.execute('SELECT datos FROM portal_config WHERE id=1').fetchone()['datos'])
        calls = []

        def google(pub, url, method='GET', data=None, headers=None, raw=False):
            calls.append((method, url))
            if method == 'GET':
                raise CloudError('no es tuyo', 404)
            if 'siteId=' + CONFIG['projectId'][:8] in url and len(calls) < 3:
                raise CloudError('ALREADY_EXISTS', 409)
            return 200, {}, {}
        with patch.object(Publisher, 'google', google):
            original = config['siteId']
            publisher = Publisher(app.db_open, None, config)
            site = publisher.claim_site(config['projectId'], config['siteId'], lambda m: None)
        self.assertNotEqual(site, original)
        with app.db_open() as db:
            saved = json.loads(db.execute('SELECT datos FROM portal_config WHERE id=1').fetchone()['datos'])
        self.assertEqual(saved['siteId'], site)


if __name__ == '__main__':
    unittest.main()
