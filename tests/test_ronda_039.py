"""Versión 0.3.9: quitar playlists sin perder su historia, campañas archivadas, tracklist y plantillas de DAW."""
import io
import tempfile
import unittest
from pathlib import Path

import app


class Ronda039Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name).resolve(); app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
        self.aid = self.c.post('/api/artistas', json={'nombre': 'Banda'}).json['id']
        self.did = self.c.post(f'/api/artistas/{self.aid}/discos', json={'nombre': 'Disco'}).json['id']
        self.songs = [self.c.post(f'/api/artistas/{self.aid}/canciones', json={'titulo': f'Tema {i}', 'disco_id': self.did}).json['id'] for i in range(3)]

    def tearDown(self):
        self.tmp.cleanup()

    def test_quitar_playlist_sin_uso_la_borra_y_con_uso_la_archiva(self):
        audio = self.c.post(f'/api/produccion/{self.songs[0]}/archivos/mezcla', data={'file': (io.BytesIO(b'x'), 'Mix.wav')}).json['id']
        free = self.c.post('/api/playlists', json={'nombre': 'Borrador', 'archivos': [audio]}).json['id']
        r = self.c.post(f'/api/playlists/{free}/quitar', json={}).json
        self.assertFalse(r['archivada'])
        self.assertNotIn(free, [p['id'] for p in self.c.get('/api/playlists').json])
        used = self.c.post('/api/playlists', json={'nombre': 'Escucha 1', 'archivos': [audio]}).json['id']
        with app.db_open() as db:
            db.execute("INSERT INTO portal_publicaciones(id,playlist_id,proyecto,email,url,estado) VALUES('pub','%s','p','a@b.com','u','Publicado')" % used)
            db.execute('''INSERT INTO portal_devoluciones(id,publicacion_id,playlist_id,email,archivo_id,cancion_id,drive_id,revision,etiqueta,texto,segundo,creado)
                          VALUES('pub:1','pub',?,'a@b.com',?,?,'d',1,'Mix','Subir voz',3,'2026-11-30')''', (used, audio, self.songs[0]))
        r = self.c.post(f'/api/playlists/{used}/quitar', json={}).json
        self.assertTrue(r['archivada'])
        self.assertTrue(self.c.get(f'/api/playlists/{used}/opciones').json['archivada'])
        self.assertEqual(len(self.c.get('/api/portal/devoluciones').json), 1)   # se conserva la historia con el artista
        self.c.post(f'/api/playlists/{used}/restaurar', json={})
        self.assertFalse(self.c.get(f'/api/playlists/{used}/opciones').json['archivada'])

    def test_quitar_playlist_con_enlace_local_no_falla(self):
        audio = self.c.post(f'/api/produccion/{self.songs[0]}/archivos/mezcla', data={'file': (io.BytesIO(b'x'), 'Mix.wav')}).json['id']
        pid = self.c.post('/api/playlists', json={'nombre': 'Vos sabés', 'archivos': [audio]}).json['id']
        with app.db_open() as db:   # un enlace de escucha local (borrador, nunca publicado en el portal)
            db.execute("INSERT INTO entregas_playlist(id,playlist_id,token_hash,nombre,instantanea,vence) VALUES('e1',?,'h','Escucha','{}',0)", (pid,))
        r = self.c.post(f'/api/playlists/{pid}/quitar', json={})
        self.assertEqual(r.status_code, 200, r.json)
        self.assertNotIn(pid, [p['id'] for p in self.c.get('/api/playlists').json])

    def test_campana_en_curso_se_archiva_y_sin_uso_se_borra(self):
        empty = self.c.post('/api/campanas', json={'nombre': 'Nueva', 'etapas': [{'tipo': 'Single', 'nombre': 'Single'}]}).json['id']
        self.assertFalse(self.c.post(f'/api/campanas/{empty}/borrar', json={}).json['archivada'])
        running = self.c.post('/api/campanas', json={'nombre': 'En curso', 'disco_id': self.did,
                                                     'etapas': [{'tipo': 'Single', 'nombre': 'Single', 'estado': 'Enviada'}]}).json['id']
        self.assertTrue(self.c.post(f'/api/campanas/{running}/borrar', json={}).json['archivada'])
        view = next(c for c in self.c.get('/api/campanas').json if c['id'] == running)
        self.assertTrue(view['archivada'])
        self.c.post(f'/api/campanas/{running}', json=dict(view, nombre='En curso (editada)'))   # editar no la desarchiva
        self.assertTrue(next(c for c in self.c.get('/api/campanas').json if c['id'] == running)['archivada'])

    def test_orden_del_tracklist_y_pista_al_incorporar(self):
        order = [self.songs[2], self.songs[0], self.songs[1]]
        self.assertEqual(self.c.post(f'/api/discos/{self.did}/orden', json={'canciones': order}).status_code, 200)
        content = self.c.get(f'/api/artistas/{self.aid}/contenido').json
        tracks = {s['id']: s.get('pista') for s in content['canciones']}
        self.assertEqual([tracks[s] for s in order], [1, 2, 3])
        self.assertEqual(self.c.post(f'/api/discos/{self.did}/orden', json={'canciones': ['otra']}).status_code, 400)
        loose = self.c.post(f'/api/artistas/{self.aid}/canciones', json={'titulo': 'Suelta'}).json['id']
        self.c.post(f'/api/discos/{self.did}/incorporar-canciones', json={'canciones': [loose], 'pistas': {loose: '4'}})
        content = self.c.get(f'/api/artistas/{self.aid}/contenido').json
        self.assertEqual(next(s for s in content['canciones'] if s['id'] == loose)['pista'], 4)

    def test_plantillas_de_fl_studio_en_data_templates(self):
        from daw_operations import native_templates
        base = Path(self.tmp.name) / 'FL Studio 2026'
        (base / 'Data' / 'Templates' / 'Minimal').mkdir(parents=True)
        (base / 'Data' / 'Templates' / 'Minimal' / 'Empty.flp').write_bytes(b'FLhd')
        (base / 'FL64.exe').write_bytes(b'')
        found = native_templates(dict(ejecutable=str(base / 'FL64.exe'), nombre='FL Studio', extension='.flp'))
        self.assertEqual([t['nombre'] for t in found], [str(Path('Minimal') / 'Empty')])

    def test_audiovisual_con_miniatura_video_y_disco(self):
        v = self.c.post('/api/audiovisual', json={'nombre': 'Clip', 'origen': 'independiente', 'plantilla': 'Videoclip', 'artista_id': self.aid}).json
        thumb = 'data:image/jpeg;base64,' + 'A' * 40
        r = self.c.post(f"/api/audiovisual/{v['id']}", json={'miniatura': thumb, 'disco_id': self.did})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json['miniatura'], thumb); self.assertEqual(r.json['disco'], 'Disco')
        self.assertEqual(self.c.post(f"/api/audiovisual/{v['id']}", json={'miniatura': 'javascript:alert(1)'}).status_code, 400)
        self.assertEqual(self.c.post(f"/api/audiovisual/{v['id']}", json={'video': 'C:/clip.txt'}).status_code, 400)


if __name__ == '__main__':
    unittest.main()


class FormularioPorTipoTest(unittest.TestCase):
    def test_respuesta_de_integrante_se_lleva_a_la_forma_de_siempre(self):
        import json
        from artist_forms import clean_answer
        answer = clean_answer(json.dumps({'version': 3, 'modo': 'integrante', 'personas': [{'nombre': 'Ana', 'instrumentos': 'Bajo, Guitarra clásica', 'capif': '123', 'roles': ['Intérprete']}],
                                          'plataformas': {'spotify': 'https://open.spotify.com/artist/x'}, 'perfil': {'genero': 'Rock'},
                                          'manager': {'nombre': 'Lu', 'telefono': '11', 'email': 'lu@x.com'}, 'proyecto': {'nombre': 'Otro nombre', 'tipo_proyecto': 'Solista'}}))
        self.assertEqual(answer['modo'], 'integrante')
        self.assertEqual(answer['personas'][0]['capif'], '123')
        self.assertIn('Guitarra clásica', answer['personas'][0]['instrumentos'])
        self.assertEqual(answer['contacto']['manager_email'], 'lu@x.com')
        self.assertEqual(answer['proyecto']['nombre'], '')       # el nombre y el tipo del proyecto los fija el productor
        self.assertFalse(answer['con_proyecto'])
        solo = clean_answer(json.dumps({'version': 3, 'modo': 'solista', 'personas': [{'nombre': 'Mara'}], 'perfil': {'genero': 'Pop', 'bio': 'Hola'},
                                        'ubicacion': {'localidad': 'Rosario'}}))
        self.assertEqual((solo['proyecto']['genero'], solo['proyecto']['localidad']), ('Pop', 'Rosario'))


class MediatecaTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.root = Path(self.tmp.name).resolve(); app.DB = self.root / 'db.sqlite3'; app.LIBRARY = self.root / 'Artistas'
        self.c = app.app.test_client()
        aid = self.c.post('/api/artistas', json={'nombre': 'Banda'}).json['id']
        self.sid = self.c.post(f'/api/artistas/{aid}/canciones', json={'titulo': 'Tema'}).json['id']

    def tearDown(self):
        self.tmp.cleanup()

    def test_videos_por_plano_sesiones_y_relacionados(self):
        clip = self.root / 'clip_final.mp4'; clip.write_bytes(b'v')
        take = self.root / 'toma1.mov'; take.write_bytes(b'v')
        project = self.root / 'clip.prproj'; project.write_bytes(b'p')
        (self.root / 'clip.xlsx').write_bytes(b'x')
        pdf = self.root / 'clip.pdf'; pdf.write_bytes(b'%PDF')
        v = self.c.post('/api/audiovisual', json={'nombre': 'Clip', 'origen': 'cancion', 'plantilla': 'Videoclip', 'canciones': [self.sid]}).json
        self.c.post(f"/api/audiovisual/{v['id']}", json={'video': str(clip), 'proyecto_editor': str(project), 'planos': [{'codigo': 'P01', 'tipo': 'PP', 'seccion': 'Estribillo'}],
                                                       'tomas': [{'numero': 'T1', 'plano': 'P01', 'ruta': str(take)}], 'referencias': [{'ruta': str(pdf)}]})
        with app.db_open() as db:
            db.execute("INSERT INTO sesiones(id,cancion_id,etapa,daw,ruta) VALUES('s1',?,'mezcla','Cubase',?)", (self.sid, str(self.root / 'Tema.cpr')))
        videos = self.c.get('/api/mediateca?tipo=video').json
        self.assertEqual(videos['cantidades']['video'], 2)
        take_row = next(f for f in videos['archivos'] if f['nombre'] == 'toma1.mov')
        self.assertEqual((take_row['plano'], take_row['escena'], take_row['cancion']), ('PP', 'Estribillo', 'Tema'))
        self.assertTrue(next(f for f in videos['archivos'] if f['nombre'] == 'clip_final.mp4')['final'])
        edit = self.c.get('/api/mediateca?tipo=edicion').json['archivos'][0]
        self.assertIn(str(self.root / 'clip.xlsx'), edit['relacionados'])   # el mismo archivo en otros formatos
        self.assertEqual(self.c.get('/api/mediateca?tipo=daw').json['archivos'][0]['detalle'], 'Cubase · mezcla')
        self.assertEqual(self.c.get('/api/mediateca?tipo=pdf').json['cantidades']['pdf'], 1)
        self.assertEqual(self.c.post('/api/mediateca/abrir', json={'ruta': 'C:/Windows/notepad.exe'}).status_code, 400)
