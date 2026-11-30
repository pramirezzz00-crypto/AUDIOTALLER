import unittest

from budget_portal import portal_state
from budgets import clean_budget, compute, payments_pdf_bytes


class PresupuestoPortalTest(unittest.TestCase):
    def test_estado_por_integrante(self):
        portal = dict(revision=2, miembros={'a': 'a@x.com', 'b': 'b@x.com'}, respuestas={})
        self.assertEqual(portal_state(portal), 'Enviado')
        portal['respuestas'] = {'a': dict(decision='aceptado', revision=2)}
        self.assertEqual(portal_state(portal), 'Aceptado parcialmente')
        portal['respuestas']['b'] = dict(decision='aceptado', revision=1)   # respondió una versión vieja
        self.assertEqual(portal_state(portal), 'Aceptado parcialmente')
        portal['respuestas']['b'] = dict(decision='ajuste', revision=2)
        self.assertEqual(portal_state(portal), 'Ajuste pedido')
        portal['respuestas']['b'] = dict(decision='aceptado', revision=2)
        self.assertEqual(portal_state(portal), 'Aceptado')
        self.assertEqual(portal_state(None), '')

    def test_pagos_y_informe(self):
        doc = clean_budget(dict(titulo='Disco', moneda='USD', cotizacion=1000, seguimiento=True,
                                bloques=[dict(id='m', titulo='Mezcla', items=[dict(concepto='Mezcla', valor=500, cantidad=1, unidad='UN')])],
                                pagos_recibidos=[dict(fecha='2026-11-30', monto=200, moneda='USD', medio='Transferencia', comprobante='C:/x/recibo.pdf'),
                                                 dict(fecha='mal', monto=5, moneda='EUR')],
                                pagos_musicos=[dict(nombre='Ana', concepto='Bajo', monto=50000, moneda='ARS', pagado=True)]))
        self.assertTrue(doc['seguimiento'])
        self.assertEqual(doc['pagos_recibidos'][1]['fecha'], '')
        self.assertEqual(doc['pagos_recibidos'][1]['moneda'], 'USD')
        self.assertGreaterEqual(doc['pagos_recibidos'][1]['monto'], 0)
        pdf = payments_pdf_bytes(doc, compute(doc, 1), {})
        self.assertTrue(pdf.startswith(b'%PDF'))
        self.assertIn(b'Informe de pagos', pdf)
        self.assertIn(b'Saldo del artista', pdf)


if __name__ == '__main__':
    unittest.main()
