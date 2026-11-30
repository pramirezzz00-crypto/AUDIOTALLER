import unittest
import xml.etree.ElementTree as ET

from av_edit import clock, edl, pick_take, scenes, timeline, xmeml

DOC = dict(nombre='Mareas', secciones=[dict(nombre='Estribillo', inicio='0:20', fin='0:30', guion='Baile en el muelle'),
                                        dict(nombre='Intro', inicio='0:00', fin='0:20', letra='Mar adentro')],
           planos=[dict(codigo='P02', seccion='Intro'), dict(codigo='P01', seccion='Intro'), dict(codigo='P03', seccion='Estribillo'), dict(codigo='P09', seccion='Nada')],
           tomas=[dict(numero='T1', plano='P01', ruta='C:\Rodaje\A 001.mov', calificacion='B buena'),
                  dict(numero='T2', plano='P01', ruta='C:\Rodaje\A002.mov', calificacion='★ seleccionada'),
                  dict(numero='T3', plano='P02', ruta='', calificacion='★ seleccionada'),
                  dict(numero='T4', plano='P03', ruta='/Volumes/SSD/B003.mov', calificacion='A alternativa')])


class MontajeTest(unittest.TestCase):
    def test_reloj_y_toma(self):
        self.assertEqual(clock('1:05'), 65)
        self.assertIsNone(clock('abc'))
        self.assertEqual(pick_take(DOC['tomas'], 'P01')['numero'], 'T2')
        self.assertIsNone(pick_take(DOC['tomas'], 'P02'))   # sin archivo no entra

    def test_escenas_ordenadas_y_cortes(self):
        names = [s['nombre'] for s in scenes(DOC)]
        self.assertEqual(names, ['Intro', 'Estribillo'])
        clips, markers = timeline(DOC, 25)
        self.assertEqual([(c['start'], c['end']) for c in clips], [(0, 250), (500, 750)])   # P01 abre la intro; P02 no tiene toma con archivo
        self.assertEqual(clips[0]['path'], 'C:\Rodaje\A002.mov')
        self.assertEqual(len(markers), 2)

    def test_xml_valido_y_edl(self):
        root = ET.fromstring(xmeml(DOC, 25, 'Mareas & co').split('\n', 2)[2])
        urls = [x.text for x in root.iter('pathurl')]
        self.assertIn('file://localhost/C:/Rodaje/A002.mov', urls)
        self.assertIn('file://localhost/Volumes/SSD/B003.mov', urls)
        text = edl(DOC, 25, 'Mareas')
        self.assertIn('001  A002     V     C        00:00:00:00 00:00:10:00 01:00:00:00 01:00:10:00', text)
        self.assertIn('* FROM CLIP NAME: B003.mov', text)
        self.assertIn('* ESCENA 01:00:00:00 1. Intro', text)

    def test_secciones_sin_tiempo(self):
        doc = dict(secciones=[dict(nombre='Verso'), dict(nombre='Coro')], planos=[], tomas=[])
        self.assertEqual([(s['inicio'], s['fin']) for s in scenes(doc)], [(0, 8), (8, 16)])


if __name__ == '__main__':
    unittest.main()
