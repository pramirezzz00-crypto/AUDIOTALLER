"""Versión 0.4.0: correcciones de presupuestos (cotización opcional, papelera, numeración) y playlists."""
import tempfile
import unittest
from pathlib import Path

import app


class Ronda040Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name).resolve(); app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_presupuesto_sin_cotizacion_en_dolares(self):
        bid = self.c.post('/api/presupuestos', json={}).json['id']
        doc = self.c.get(f'/api/presupuestos/{bid}').json['presupuesto']
        self.assertEqual(doc['cotizacion'], 0)
        doc.update(cotizacion='', bloques=[dict(id='a', titulo='Personal artístico', items=[dict(concepto='Baterista', valor=20, cantidad=3, unidad='h')])])
        r = self.c.post(f'/api/presupuestos/{bid}', json=doc)
        self.assertEqual(r.status_code, 200, r.json)
        self.assertEqual(r.json['calculo']['total'], 60)
        doc['moneda_pdf'] = 'ARS'   # sin cotización el PDF queda en dólares en vez de fallar
        self.c.post(f'/api/presupuestos/{bid}', json=doc)
        self.assertEqual(self.c.get(f'/api/presupuestos/{bid}.pdf').status_code, 200)

    def test_borrar_va_a_la_papelera_y_se_restaura(self):
        a = self.c.post('/api/presupuestos', json={}).json['id']
        b = self.c.post('/api/presupuestos', json={}).json['id']
        numbers = {p['id']: p['numero'] for p in self.c.get('/api/presupuestos').json['presupuestos']}
        self.assertNotEqual(numbers[a], numbers[b])
        group = self.c.post(f'/api/presupuestos/{a}/borrar').json['grupo']
        self.assertNotIn(a, [p['id'] for p in self.c.get('/api/presupuestos').json['presupuestos']])
        self.assertIn('presupuesto', [x['tipo'] for x in self.c.get('/api/papelera-entidades').json])
        c = self.c.post('/api/presupuestos', json={}).json['id']   # el número no se repite aunque haya uno en la Papelera
        self.assertNotIn(self.c.get(f'/api/presupuestos/{c}').json['presupuesto']['numero'], numbers.values())
        self.c.post(f'/api/papelera-entidades/{group}/restaurar', json={})
        self.assertIn(a, [p['id'] for p in self.c.get('/api/presupuestos').json['presupuestos']])
        self.c.post(f'/api/presupuestos/{a}/borrar')
        self.assertEqual(self.c.delete(f'/api/papelera-entidades/{group}').status_code, 200)
        self.assertEqual(self.c.get(f'/api/presupuestos/{a}').status_code, 400)

    def test_no_se_borra_si_esta_en_el_portal(self):
        bid = self.c.post('/api/presupuestos', json={}).json['id']
        from redesign import doc_get, doc_put
        with app.db_open() as db:
            doc = doc_get(db, 'presupuesto', bid, {}); doc['portal'] = dict(id='x', url='u', miembros={}, revision=1); doc_put(db, 'presupuesto', bid, doc)
        r = self.c.post(f'/api/presupuestos/{bid}/borrar')
        self.assertEqual(r.status_code, 400)
        self.assertIn('portal', r.json['error'])

    def test_cara_del_productor_accesos_y_registro(self):
        from portal_access import log_event
        from redesign import doc_get, doc_put
        aid = self.c.post('/api/artistas', json={'nombre': 'Fede'}).json['id']
        with app.db_open() as db:
            doc_put(db, 'artista', aid, dict(personas=[dict(nombre='Federico Rojas', email='fede@example.com', telefono='+54 9 11 5555-0000')]))
        bid = self.c.post('/api/presupuestos', json={}).json['id']
        with app.db_open() as db:
            doc = doc_get(db, 'presupuesto', bid, {})
            doc['portal'] = dict(id='b' * 32, url='https://demo.web.app/b/' + 'b' * 32, proyecto='demo', revision=1, miembros={'uid1': 'fede@example.com'},
                                 respuestas={'uid1': dict(decision='aceptado', revision=1)})
            doc_put(db, 'presupuesto', bid, doc)
            log_event(db, 'presupuesto', 'Enviado', 'Presupuesto', ['fede@example.com'], doc['portal']['url'])
        data = self.c.get('/api/portal/accesos').json
        person = next(p for p in data['personas'] if p['email'] == 'fede@example.com')
        self.assertEqual(person['nombre'], 'Federico Rojas')
        self.assertEqual(person['presupuestos'][0]['respuesta'], 'aceptado')
        self.assertEqual(data['registro'][0]['accion'], 'Enviado')
        acc = self.c.get(f'/api/presupuestos/{bid}/accesos').json
        self.assertEqual(acc['accesos'][0]['telefono'], '+54 9 11 5555-0000')
        self.assertTrue(acc['url'].endswith('b' * 32))

    def test_deshacer_general_de_borrados(self):
        # Estudio (documento), lista de beats (tabla) y artista a la papelera: los tres vuelven con Deshacer.
        sid = self.c.post('/api/estudios', json={'nombre': 'Estudio Norte'}).json['id']
        r = self.c.post(f'/api/estudios/{sid}/borrar', json={})
        self.assertNotIn(sid, [x['id'] for x in self.c.get('/api/estudios').json['estudios']])
        self.assertEqual(self.c.post('/api/deshacer/' + r.json['deshacer']).status_code, 200)
        self.assertIn('Estudio Norte', [x['nombre'] for x in self.c.get('/api/estudios').json['estudios']])
        pid = self.c.post('/api/beats/playlists', json={'nombre': 'Trap'}).json['id']
        r = self.c.delete(f'/api/beats/playlists/{pid}')
        token = r.headers.get('X-Deshacer')
        self.assertTrue(token)
        self.c.post('/api/deshacer/' + token)
        self.assertIn(pid, [x['id'] for x in self.c.get('/api/beats/playlists').json['listas']])
        aid = self.c.post('/api/artistas', json={'nombre': 'Banda'}).json['id']
        token = self.c.post(f'/api/papelera-entidades/artista/{aid}', json={}).json['deshacer']
        self.assertEqual(self.c.get('/api/papelera-entidades').json[0]['id'], aid)
        self.c.post('/api/deshacer/' + token)
        self.assertEqual(self.c.get('/api/papelera-entidades').json, [])
        self.assertEqual(self.c.post('/api/deshacer/' + token).status_code, 400)   # no se deshace dos veces
        # Las operaciones comunes no quedan en el registro.
        before = self.count_journal()
        self.c.post('/api/estudios', json={'nombre': 'Otro'})
        self.assertEqual(self.count_journal(), before)

    def count_journal(self):
        with app.db_open() as db:
            return db.execute('SELECT COUNT(*) FROM deshacer_filas').fetchone()[0]

    def test_artista_nuevo_aparece_en_opciones(self):
        aid = self.c.post('/api/artistas', json={'nombre': 'Recién llegado'}).json['id']
        self.assertIn(aid, [a['id'] for a in self.c.get('/api/presupuestos/opciones').json['artistas_det']])


if __name__ == '__main__':
    unittest.main()


def stacked_chart():
    """Dos gráficos apilados (frente y atrás) con grilla gris y una curva de color cada uno."""
    import io
    import math
    from PIL import Image, ImageDraw
    img = Image.new('RGB', (640, 420), 'white'); d = ImageDraw.Draw(img)
    for top, color, tilt in ((20, (20, 160, 140), 0), (215, (200, 120, 20), 1)):
        bottom = top + 180
        for k in range(7):
            y = top + k * 30
            d.line([(40, y), (620, y)], fill=(150, 150, 150), width=1)
        for k in range(12):
            x = 40 + k * 52
            d.line([(x, top), (x, bottom)], fill=(150, 150, 150), width=1)
        d.rectangle([40, top, 620, bottom], outline=(60, 60, 60), width=2)
        pts = [(x, top + 70 + 25 * math.sin(x / 70) + tilt * (x - 40) / 12) for x in range(45, 616)]
        d.line(pts, fill=color, width=3)
    out = io.BytesIO(); img.save(out, 'PNG')
    return out.getvalue()


class MicrofonosTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name).resolve(); app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_graficos_apilados_se_leen_por_separado(self):
        from mic_curves import read_curve
        reading, _ = read_curve(stacked_chart())
        self.assertTrue(reading['ok'], reading['mensaje'])
        self.assertEqual(len(reading['curvas']), 2)
        self.assertIn('2 gráficos', reading['mensaje'])

    def test_tengo_foto_curvas_y_vista(self):
        import io
        mic = self.c.post('/api/microfonos', json={'modelo': 'AEA R84', 'tipo': 'Cinta', 'patron': 'Figura 8', 'tengo': False,
                                                   'curvas': [{'nombre': 'Frente', 'puntos': '20:-2, 1k:0'}, {'nombre': 'Atrás', 'puntos': '20:-3, 1k:0'}]}).json
        self.assertFalse(mic['tengo'])
        self.assertEqual([c['nombre'] for c in mic['curvas']], ['Frente', 'Atrás'])
        up = self.c.post(f"/api/microfonos/{mic['key']}/ficha?tipo=curva", data={'file': (io.BytesIO(stacked_chart()), 'r84.png')}).json
        self.assertEqual(len(up['curvas']), 2)
        self.assertFalse(up['tengo'])   # subir la ficha no lo hace tuyo
        photo = self.c.post(f"/api/microfonos/{mic['key']}/ficha?tipo=foto", data={'file': (io.BytesIO(b'\x89PNG foto'), 'r84.png')}).json
        self.assertTrue(photo['foto'])
        self.assertEqual(self.c.get(f"/api/microfonos/{mic['key']}/ficha?tipo=foto").data, b'\x89PNG foto')
        opts = self.c.post(f"/api/microfonos/{mic['key']}/opciones", json={'tengo': True, 'vista': 'imagen'}).json
        self.assertEqual((opts['tengo'], opts['vista']), (True, 'imagen'))
        axes = self.c.post(f"/api/microfonos/{mic['key']}/ejes", json={'curva': 1, 'f0': 20, 'f1': 20000, 'top': 0, 'bottom': -10}).json
        self.assertNotEqual(axes['curvas'][1]['ejes'], up['curvas'][1]['ejes'])
        self.assertEqual(axes['curvas'][0]['ejes'], up['curvas'][0]['ejes'])

    def test_desde_web_solo_direcciones_publicas(self):
        mic = self.c.post('/api/microfonos', json={'modelo': 'Guerrilla K67'}).json
        r = self.c.post(f"/api/microfonos/{mic['key']}/desde-web", json={'url': 'http://127.0.0.1:5000/'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('local', r.json['error'])


class PortalRespuestasTest(unittest.TestCase):
    """0.4.1: las respuestas de los presupuestos llegan solas a AudioTaller y se puede dar una contraseña nueva."""
    CONFIG = dict(projectId='audiotaller-test', apiKey='AIza' + 'X' * 35, driveApiKey='AIza' + 'Y' * 35,
                  siteId='audiotaller-test-portal', producerName='Mi estudio', color='#55d6be')

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name).resolve(); app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
        self.c.post('/api/portal/config', json=self.CONFIG)
        from redesign import doc_get, doc_put
        self.bid = self.c.post('/api/presupuestos', json={'titulo': 'Disco Bruma'}).json['id']
        with app.db_open() as db:
            doc = doc_get(db, 'presupuesto', self.bid, {})
            doc['portal'] = dict(id='b' * 32, url='https://audiotaller-test-portal.web.app/b/' + 'b' * 32, proyecto='audiotaller-test', revision=1,
                                 miembros={'u1': 'ana@example.com', 'u2': 'beto@example.com'})
            doc_put(db, 'presupuesto', self.bid, doc)

    def tearDown(self):
        self.tmp.cleanup()

    def test_revisar_respuestas_cambia_el_estado_solo(self):
        from unittest.mock import patch
        from cloud_portal import Publisher, fields
        answers = {'documents': [{'name': 'x/respuestas/u1', 'fields': fields(dict(decision='rechazado', comentario='¿me revisás el catering?', revision=1, createdAt='2026-12-01T10:00:00Z'))}]}

        def google(self_, url, method='GET', data=None, headers=None, raw=False):
            if '/respuestas' in url:
                return 200, {}, answers
            return 200, {}, {}
        with patch.object(Publisher, 'google', google):
            r = self.c.post('/api/portal/sincronizar', json={}).json
        self.assertEqual(r['presupuestos'][0]['decision'], 'rechazado')
        self.assertIn('catering', r['presupuestos'][0]['comentario'])
        item = next(b for b in self.c.get('/api/presupuestos').json['presupuestos'] if b['id'] == self.bid)
        self.assertEqual((item['estado'], item['en_portal'], item['destinatarios']), ('Rechazado', True, 2))
        self.assertEqual(item['respuestas'][0]['email'], 'ana@example.com')
        registro = self.c.get('/api/portal/accesos').json['registro']
        self.assertTrue(any('Rechazado por ana@example.com' in e['accion'] for e in registro))
        with patch.object(Publisher, 'google', google):   # la segunda vez no hay novedades
            self.assertEqual(self.c.post('/api/portal/sincronizar', json={}).json['presupuestos'], [])

    def test_contrasena_nueva(self):
        from unittest.mock import patch
        from cloud_portal import Publisher
        calls = []

        def google(self_, url, method='GET', data=None, headers=None, raw=False):
            calls.append((url, data))
            if url.endswith('accounts:lookup'):
                return 200, {}, {'users': [{'localId': 'u1'}]}
            return 200, {}, {}
        with patch.object(Publisher, 'google', google):
            r = self.c.post('/api/portal/accesos/clave', json={'email': 'Ana@example.com'}).json
        self.assertEqual(r['email'], 'ana@example.com')
        self.assertGreaterEqual(len(r['password']), 12)
        self.assertEqual(calls[-1][1], {'localId': 'u1', 'password': r['password']})
