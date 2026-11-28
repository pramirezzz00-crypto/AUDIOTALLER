"""Directorio de estudios: ficha, import/export y compatibilidad con el plan de grabación."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
from recording_plan import clean_plan
from studio_directory import clean_studio, evaluate, plan_requirements

ROOMS = [dict(id='sala', nombre='Sala', tipo='Sala'), dict(id='iso', nombre='Aislación 1', tipo='Aislación'), dict(id='cr', nombre='Control', tipo='Control')]
# Piano de cola: ORTF (2 condensadores) + A/B (2) + ambiente (1) = 5 entradas, como el ejemplo del anexo del prompt.
PIANO = dict(modo='simultanea', salas=ROOMS, equipos=[dict(id='p', tipo='piano', sala='sala')], mezclas=[dict(id='m', nombre='Pianista')],
             fuentes=[dict(id='1', fuente='Piano', tecnica='ortf', mic='NEUMANN KM184', sala='sala'), dict(id='2', fuente='Piano', tecnica='ortf', mic='NEUMANN KM184', sala='sala'),
                      dict(id='3', fuente='Piano', tecnica='ab', mic='DPA 4099', sala='sala'), dict(id='4', fuente='Piano', tecnica='ab', mic='DPA 4099', sala='sala'),
                      dict(id='5', fuente='Ambiente', tecnica='ambiente', mic='AKG C414', sala='sala')])


def studio(**extra):
    base = dict(nombre='Estudio', entradas=24, cabinas=1, mezclas_auriculares=4, instrumentos=['Piano de cola Yamaha C3'], inventario_completo=True,
                microfonos=[dict(modelo='Neumann KM184', cantidad=2), dict(modelo='DPA 4099', cantidad=2), dict(modelo='AKG C414', cantidad=1)])
    base.update(extra)
    return clean_studio(base)


class CompatibilityTest(unittest.TestCase):
    def setUp(self):
        self.plan = clean_plan(PIANO)

    def test_compatible_cuando_tiene_todo(self):
        result = evaluate(studio(), self.plan)
        self.assertEqual(result['veredicto'], 'Compatible')
        self.assertEqual(result['cobertura'], 100)

    def test_cuenta_cantidades_no_solo_modelos(self):
        result = evaluate(studio(microfonos=[dict(modelo='NEUMANN KM184', cantidad=1), dict(modelo='DPA 4099', cantidad=2), dict(modelo='AKG C414', cantidad=1)]), self.plan)
        row = next(r for r in result['filas'] if 'KM184' in r['requisito'])
        self.assertEqual((row['requisito'], row['estado']), ('2 × NEUMANN KM184', 'falta'))
        self.assertEqual(result['veredicto'], 'Compatible si llevás equipo')

    def test_desconocido_no_es_faltante(self):
        result = evaluate(studio(microfonos=[], inventario_completo=False, instrumentos=[], entradas=None, mezclas_auriculares=None), self.plan)
        self.assertEqual(result['veredicto'], 'Falta confirmar')
        self.assertTrue(all(r['estado'] == 'desconocido' for r in result['filas']))
        self.assertEqual(result['cobertura'], 0)

    def test_reemplazo_posible_del_mismo_tipo_y_patron(self):
        result = evaluate(studio(microfonos=[dict(modelo='RODE NT5', cantidad=2), dict(modelo='DPA 4099', cantidad=2), dict(modelo='AKG C414', cantidad=1)]), self.plan)
        row = next(r for r in result['filas'] if 'KM184' in r['requisito'])
        self.assertEqual(row['estado'], 'reemplazo'); self.assertIn('RODE NT5', row['detalle']); self.assertIn('no suena igual', row['detalle'])
        self.assertEqual(result['veredicto'], 'Compatible con reemplazos')

    def test_entradas_insuficientes_es_incompatible_aunque_sobren_micros(self):
        self.assertEqual(evaluate(studio(entradas=4), self.plan)['veredicto'], 'Incompatible')

    def test_lo_que_lleva_el_productor_no_se_pide(self):
        plan = clean_plan(dict(PIANO, fuentes=[dict(f, aporta='Productor') if f['mic'] == 'DPA 4099' else f for f in PIANO['fuentes']]))
        result = evaluate(studio(microfonos=[dict(modelo='NEUMANN KM184', cantidad=2), dict(modelo='AKG C414', cantidad=1)]), plan)
        self.assertEqual(next(r for r in result['filas'] if 'DPA' in r['requisito'])['estado'], 'aporta')
        self.assertEqual(result['veredicto'], 'Compatible')

    def test_overdubs_reutiliza_micros_y_entradas(self):
        plan = clean_plan(dict(modo='overdubs', salas=ROOMS, fuentes=[
            dict(id='v', fuente='Voz', tecnica='puntual', mic='SHURE SM7B', sala='iso'), dict(id='g', fuente='Guitarra', tecnica='puntual', mic='SHURE SM7B', sala='sala'),
            dict(id='b1', fuente='Batería', tecnica='spaced_oh', mic='AKG C414', sala='sala'), dict(id='b2', fuente='Batería', tecnica='spaced_oh', mic='AKG C414', sala='sala'),
            dict(id='b3', fuente='Batería', tecnica='puntual', mic='SHURE SM57', sala='sala')]))
        req = plan_requirements(plan)
        self.assertEqual(req['entradas'], 3)                                   # la batería es la toma más grande
        self.assertEqual(req['microfonos'][('SHURE SM7B', False)], 1)          # voz y guitarra en tomas distintas
        self.assertEqual(req['cabinas'], 0)
        simultaneous = plan_requirements(clean_plan(dict(plan, modo='simultanea')))
        self.assertEqual((simultaneous['entradas'], simultaneous['microfonos'][('SHURE SM7B', False)], simultaneous['cabinas']), (5, 2, 1))


class StudioApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        root = Path(self.tmp.name)
        app.DB = root / 'db.sqlite3'; app.LIBRARY = root / 'Artistas'
        self.c = app.app.test_client()
        aid = self.c.post('/api/artistas', json={'nombre': 'Pianista'}).json['id']
        self.song = self.c.post(f'/api/artistas/{aid}/canciones', json={'titulo': 'Nocturno'}).json['id']

    def tearDown(self):
        self.tmp.cleanup()

    def test_ficha_import_export_y_ranking(self):
        good = self.c.post('/api/estudios', json=dict(nombre='Estudio Piano', entradas=24, mezclas_auriculares=4, inventario_completo=True,
                                                      instrumentos=['Piano de cola'], microfonos=[dict(modelo='neumann km184', cantidad=2), dict(modelo='DPA 4099', cantidad=2),
                                                                                                    dict(modelo='AKG C414', cantidad=1)])).json
        self.assertEqual(good['microfonos'][0]['modelo'], 'NEUMANN KM184')
        self.c.post('/api/estudios', json=dict(nombre='Sala chica', entradas=2))
        exported = self.c.get(f"/api/estudios/{good['id']}/exportar")
        self.assertIn('.studio.json', exported.headers['Content-Disposition'])
        imported = self.c.post('/api/estudios/importar', json=json.loads(exported.data)).json
        self.assertEqual(imported['nombre'], 'Estudio Piano')
        self.assertEqual(self.c.post('/api/estudios/importar', json={'estudio': {}}).status_code, 400)
        self.assertEqual(self.c.get(f'/api/estudios/compatibilidad/{self.song}').status_code, 400)   # sin plan todavía
        self.c.post(f'/api/plan-grabacion/{self.song}', json=PIANO)
        result = self.c.get(f'/api/estudios/compatibilidad/{self.song}').json
        self.assertEqual(result['requisitos']['entradas'], 5)
        self.assertEqual([r['veredicto'] for r in result['resultados']], ['Compatible', 'Compatible', 'Incompatible'])
        self.c.post(f"/api/estudios/{good['id']}/borrar", json={})
        self.assertEqual(len(self.c.get('/api/estudios').json['estudios']), 2)


if __name__ == '__main__':
    unittest.main()
