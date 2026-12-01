"""Plan de grabación: guardado, exportes (Excel, PDF, REAPER, DAWproject) y sesión creada en la etapa Grabación."""
import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
from recording_plan import clean_plan, phantom_warnings, write_rpp

# El ejemplo de la planilla «Hoja de ruta»: guitarra con XY y ORTF en Control 2, voz con dos micrófonos en Sala 2.
PLAN = dict(titulo='Vos sabés', frecuencia=48000, bits=24, modo='overdubs', notas='Las mezclas se regulan desde los envíos del DAW.',
            salas=[dict(id='sala2', nombre='Sala 2', tipo='Sala', x=20, y=20, w=300, h=260, color='#D9A0C0', cables='Cables rojos'),
                   dict(id='control2', nombre='Control 2', tipo='Control', x=340, y=20, w=320, h=260, color='#333333', cables='Cables negros'),
                   dict(id='cr', nombre='Control Room', tipo='Control', x=20, y=300, w=640, h=300, color='#9AA0A6')],
            equipos=[dict(id='pb2', tipo='patchbay', nombre='Patchbay Sala 2', x=200, y=200, sala='sala2'),
                     dict(id='pbc', tipo='patchbay', nombre='Patchbay Control 2', x=420, y=200, sala='control2'),
                     dict(id='x32', tipo='consola', nombre='X32', x=330, y=480, sala='cr'), dict(id='pc', tipo='pc', nombre='PC', x=560, y=480, sala='cr'),
                     dict(id='hp1', tipo='auriculares', nombre='Guitarrista', x=500, y=120, sala='control2')],
            fuentes=[dict(id='g1', canal=1, fuente='GUIT', etiqueta='X', tecnica='xy', mic='AKG C1000', tipo='Condensador', phantom=True, patchbay='1', sala='control2', x=470, y=150),
                     dict(id='g2', canal=2, fuente='GUIT', etiqueta='Y', tecnica='xy', mic='AKG C1000', tipo='Condensador', phantom=True, patchbay='2', sala='control2', x=470, y=150),
                     dict(id='g3', canal=3, fuente='OH', etiqueta='L', tecnica='ortf', mic='AKG C3000', tipo='Condensador', phantom=True, patchbay='3', sala='control2', x=460, y=90),
                     dict(id='g4', canal=4, fuente='OH', etiqueta='R', tecnica='ortf', mic='AKG C3000', tipo='Condensador', phantom=True, patchbay='4', sala='control2', x=480, y=90),
                     dict(id='v1', canal=5, fuente='VOZ', tecnica='doble', mic='SHURE KSM32', tipo='Condensador', phantom=True, patchbay='5', sala='sala2', x=120, y=100),
                     dict(id='v2', canal=6, fuente='VOZ', tecnica='doble', mic='PBM R1', tipo='Cinta', phantom=False, patchbay='6', sala='sala2', x=140, y=100,
                          notas='Antipop sobre un pie individual.')],
            mezclas=[dict(id='m1', nombre='Guitarrista', salida='Bus 3 y 4', envios=['g1', 'g2', 'v1', 'click']),
                     dict(id='m2', nombre='Cantante', salida='11/12', envios=['v1', 'v2', 'click'])],
            pistas_extra=[dict(nombre='Audio Click', salida='Control Room'), dict(nombre='Voz guía', salida='Control Room')])


class RecordingPlanTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name)
        app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
        aid = self.c.post('/api/artistas', json={'nombre': 'Javier Araujo'}).json['id']
        self.sid = self.c.post(f'/api/artistas/{aid}/canciones', json={'titulo': 'Vos sabés'}).json['id']

    def tearDown(self):
        self.tmp.cleanup()

    def test_conexiones_a_mano_escenario_y_hoja_conexiones(self):
        plan = dict(PLAN, equipos=PLAN['equipos'] + [dict(id='dr', tipo='bateria', x=100, y=100, sala='sala2', rot=45), dict(id='raro', tipo='nave espacial')],
                    conexiones=[dict(id='c1', desde='v2', hasta='x32', tipo='Señal', punto='24', nota='Directo al preamp'),
                                dict(id='c2', desde='x32', hasta='hp1', tipo='Auriculares', punto='Bus 5 y 6'),
                                dict(id='c3', desde='v1', hasta='no-existe'), dict(id='c4', desde='x32', hasta='x32')])
        saved = self.c.post(f'/api/plan-grabacion/{self.sid}', json=plan).json['plan']
        self.assertEqual([c['id'] for c in saved['conexiones']], ['c1', 'c2'])   # sin destinos inexistentes ni bucles
        self.assertEqual((saved['equipos'][-2]['tipo'], saved['equipos'][-2]['rot'], saved['equipos'][-1]['tipo']), ('bateria', 45, 'otro'))
        from recording_plan import all_links, connections
        lines, _, _ = connections(saved)
        self.assertNotIn('v2', [s['id'] for s, _ in lines])                     # la conexión a mano reemplaza al cable automático
        rows = all_links(saved)
        self.assertIn(('VOZ (PBM R1)', 'X32', 'Señal', '24', 'Manual', 'Directo al preamp'), rows)
        self.assertNotIn('Automática', [r[4] for r in rows if r[1] == 'Guitarrista'])   # los auriculares conectados a mano no duplican el automático
        book = zipfile.ZipFile(io.BytesIO(self.c.get(f'/api/plan-grabacion/{self.sid}/excel').data))
        self.assertIn('xl/worksheets/sheet4.xml', book.namelist())
        sheet = book.read('xl/worksheets/sheet4.xml').decode()
        self.assertIn('Directo al preamp', sheet); self.assertIn('Bus 5 y 6', sheet)
        self.assertIn('Conexiones', book.read('xl/workbook.xml').decode())
        self.assertEqual(self.c.get(f'/api/plan-grabacion/{self.sid}/pdf').status_code, 200)

    def test_curva_leida_de_un_pdf_y_ejes_corregibles(self):
        try:
            from PIL import Image, ImageDraw
        except ImportError:
            self.skipTest('Pillow no está instalado')
        import math
        W, H, x0, x1, y0, y1 = 800, 450, 60, 770, 30, 400
        img = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(img)
        X = lambda f: x0 + (math.log10(f) - math.log10(20)) / 3 * (x1 - x0)
        Y = lambda db: y0 + (10 - db) / 30 * (y1 - y0)
        for db in range(-20, 11, 5):
            d.line([(x0, Y(db)), (x1, Y(db))], fill=(185, 185, 185))
        for f in (20, 100, 1000, 10000, 20000):
            d.line([(X(f), y0), (X(f), y1)], fill=(185, 185, 185))
        d.rectangle([x0, y0, x1, y1], outline=(80, 80, 80), width=2)
        shape = lambda f: 5 * math.exp(-(math.log10(f) - 3.7) ** 2 / 0.05) - 8 * math.exp(-(math.log10(f) - 1.4) ** 2 / 0.1)
        d.line([(X(10 ** (1.30103 + i * 3 / 400)), Y(shape(10 ** (1.30103 + i * 3 / 400)))) for i in range(401)], fill=(30, 60, 200), width=3)
        pdf = io.BytesIO(); img.save(pdf, 'PDF')
        mic = self.c.post('/api/microfonos', json={'modelo': 'Manual 1', 'tipo': 'Condensador', 'patron': 'Cardioide'}).json
        read = self.c.post(f"/api/microfonos/{mic['key']}/ficha?tipo=curva", data={'file': (io.BytesIO(pdf.getvalue()), 'manual.pdf')}).json
        self.assertTrue(read['lectura']['ok'], read['lectura'])
        self.assertTrue(read['curva'].endswith('.png') and read['archivo'].endswith('.pdf'))   # la imagen de la curva y el manual como ficha
        self.assertEqual((read['ejes']['top'], read['ejes']['bottom']), (10.0, -20.0))
        worst = max(abs(db - (shape(f) - shape(1000))) for f, db in read['puntos'])
        self.assertLess(worst, 1.0)
        moved = self.c.post(f"/api/microfonos/{mic['key']}/ejes", json={'f0': 20, 'f1': 20000, 'top': 20, 'bottom': -40}).json
        self.assertGreater(max(db for _, db in moved['puntos']), max(db for _, db in read['puntos']))   # el doble de escala
        self.assertEqual(self.c.post(f"/api/microfonos/{mic['key']}/ejes", json={'top': -5, 'bottom': 5}).status_code, 400)
        # Ilegible: queda la imagen del usuario y se avisa
        noise = io.BytesIO(); Image.effect_noise((500, 300), 100).convert('RGB').save(noise, 'PNG')
        bad = self.c.post(f"/api/microfonos/{mic['key']}/ficha?tipo=curva", data={'file': (io.BytesIO(noise.getvalue()), 'borrosa.png')}).json
        self.assertFalse(bad['lectura']['ok']); self.assertTrue(bad['curva'].endswith('.png')); self.assertFalse(bad['curva_auto'])
        self.c.post(f"/api/microfonos/{mic['key']}/borrar", json={})

    def test_biblioteca_de_microfonos_con_ficha(self):
        self.assertEqual(self.c.post('/api/microfonos', json={'modelo': '', 'tipo': 'Cinta'}).status_code, 400)
        self.assertEqual(self.c.post('/api/microfonos', json={'modelo': 'x', 'ficha_url': 'javascript:alert(1)'}).status_code, 400)
        mic = self.c.post('/api/microfonos', json={'modelo': 'Mi Cinta 1', 'tipo': 'Cinta', 'patron': 'Figura 8', 'phantom': False, 'caracteristicas': 'oscuro'}).json
        self.assertEqual(mic['modelo'], 'MI CINTA 1')
        catalog = self.c.get('/api/plan-grabacion/catalogo').json
        self.assertEqual(catalog['microfonos']['MI CINTA 1']['tipo'], 'Cinta')
        self.assertIn('bateria', catalog['escenario'])
        self.assertEqual(self.c.post(f"/api/microfonos/{mic['key']}/ficha", data={'file': (io.BytesIO(b'x'), 'virus.exe')}).status_code, 400)
        up = self.c.post(f"/api/microfonos/{mic['key']}/ficha", data={'file': (io.BytesIO(b'%PDF-1.4 curva'), 'curva.pdf')})
        self.assertEqual(up.status_code, 200, up.get_data(as_text=True))
        response = self.c.get(f"/api/microfonos/{mic['key']}/ficha")
        self.assertEqual(response.data, b'%PDF-1.4 curva'); response.close()   # en Windows un archivo abierto no se puede borrar
        stored = Path(self.tmp.name) / 'Microfonos' / up.json['archivo']
        self.assertTrue(stored.is_file())
        curve = self.c.post(f"/api/microfonos/{mic['key']}/ficha?tipo=curva", data={'file': (io.BytesIO(b'\x89PNG curva'), 'curva.png')}).json
        self.assertEqual((curve['archivo'], curve['curva'].endswith('.png')), (up.json['archivo'], True))   # la curva no pisa la ficha
        again = self.c.post('/api/microfonos', json={'modelo': 'Mi Cinta 1', 'tipo': 'Cinta', 'puntos': '50:-3, 1k:0, 6k:+4,5, 15 kHz: -2 dB, 99k:0'}).json
        self.assertEqual(again['puntos'], [[50.0, -3.0], [1000.0, 0.0], [6000.0, 4.0], [15000.0, -2.0]])
        self.assertTrue(again['curva'])                                            # editar conserva lo subido
        curve_file = Path(self.tmp.name) / 'Microfonos' / again['curva']
        token = self.c.post(f"/api/microfonos/{mic['key']}/borrar", json={}).json['deshacer']
        self.assertNotIn('MI CINTA 1', self.c.get('/api/plan-grabacion/catalogo').json['microfonos'])
        # Las copias de la ficha y la curva se conservan: Deshacer devuelve el micrófono completo.
        self.assertTrue(curve_file.exists() and stored.exists())
        self.c.post('/api/deshacer/' + token)
        self.assertIn('MI CINTA 1', self.c.get('/api/plan-grabacion/catalogo').json['microfonos'])

    def test_guarda_y_limpia_el_plan(self):
        dirty = dict(PLAN, frecuencia=999999, fuentes=PLAN['fuentes'] + [dict(id='x', tecnica='inventada', sala='no-existe', canal=-4, fuente='A' * 500)])
        saved = self.c.post(f'/api/plan-grabacion/{self.sid}', json=dirty).json['plan']
        self.assertEqual(saved['frecuencia'], 192000)
        last = saved['fuentes'][-1]
        self.assertEqual((last['tecnica'], last['sala'], last['canal'], len(last['fuente'])), ('puntual', '', 0, 60))
        self.assertEqual(self.c.get(f'/api/plan-grabacion/{self.sid}').json['plan']['mezclas'][0]['envios'], ['g1', 'g2', 'v1', 'click'])

    def test_aviso_de_phantom_en_microfonos_de_cinta(self):
        warnings = phantom_warnings(clean_plan(PLAN))
        self.assertEqual(warnings, ['NO poner phantom power al canal 6 (PBM R1, cinta).'])

    def test_excel_con_las_tres_hojas_de_la_hoja_de_ruta(self):
        self.c.post(f'/api/plan-grabacion/{self.sid}', json=PLAN)
        response = self.c.get(f'/api/plan-grabacion/{self.sid}/excel')
        self.assertEqual(response.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(response.data)) as book:
            workbook = book.read('xl/workbook.xml').decode()
            for name in ('Consola', 'DAW', 'Rider micrófonos'):
                self.assertIn(f'name="{name}"', workbook)
            consola = book.read('xl/worksheets/sheet1.xml').decode()
            self.assertIn('SHURE KSM32', consola); self.assertIn('NO poner phantom power al canal 6', consola)
            self.assertIn('<mergeCell', consola)   # sala agrupada como en la planilla
            self.assertIn('Audio Click', book.read('xl/worksheets/sheet2.xml').decode())
            self.assertIn('ORTF', book.read('xl/worksheets/sheet3.xml').decode())

    def test_pdf_con_plano_input_list_y_tecnicas(self):
        self.c.post(f'/api/plan-grabacion/{self.sid}', json=PLAN)
        response = self.c.get(f'/api/plan-grabacion/{self.sid}/pdf')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data.startswith(b'%PDF'))
        self.assertIn(b'ORTF', response.data); self.assertIn(b'Input list', response.data)

    def test_reaper_con_entradas_y_envios_a_auriculares(self):
        rpp = write_rpp(clean_plan(PLAN), 'Vos sabés')
        self.assertIn('SAMPLERATE 48000 1 0', rpp)
        self.assertIn('REC 0 4 1', rpp)          # VOZ KSM32 graba de la entrada 5
        self.assertIn('NAME "AUR · Cantante"', rpp)
        self.assertIn('HWOUT 10 0', rpp)          # salida 11/12
        self.assertIn('HWOUT 2 0', rpp)           # Bus 3 y 4
        self.assertIn('MAINSEND 0 0', rpp)        # las mezclas de auriculares no van al master

    def test_crea_la_sesion_en_grabacion_sin_pisar_otra(self):
        self.c.post(f'/api/plan-grabacion/{self.sid}', json=PLAN)
        first = self.c.post(f'/api/plan-grabacion/{self.sid}/crear-sesion', json={'daw': 'reaper'}).json
        second = self.c.post(f'/api/plan-grabacion/{self.sid}/crear-sesion', json={'daw': 'dawproject'}).json
        self.assertTrue(first['nombre'].endswith('_V001.rpp')); self.assertTrue(second['nombre'].endswith('_V001.dawproject'))
        third = self.c.post(f'/api/plan-grabacion/{self.sid}/crear-sesion', json={'daw': 'reaper'}).json
        self.assertTrue(third['nombre'].endswith('_V002.rpp'))
        self.assertTrue(Path(first['ruta']).is_file())
        with zipfile.ZipFile(second['ruta']) as package:
            self.assertIn('Control 2', package.read('project.xml').decode())
        sessions = self.c.get(f'/api/produccion/{self.sid}').json.get('sesiones', [])
        self.assertEqual(len([s for s in sessions if s['etapa'] == 'grabacion']), 3)

    def test_sin_fuentes_no_exporta(self):
        self.c.post(f'/api/plan-grabacion/{self.sid}', json=dict(PLAN, fuentes=[]))
        self.assertEqual(self.c.get(f'/api/plan-grabacion/{self.sid}/excel').status_code, 400)


if __name__ == '__main__':
    unittest.main()
