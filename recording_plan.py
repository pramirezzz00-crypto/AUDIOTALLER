"""Plan de grabación de una canción: planta de salas, input list, técnicas de microfonía,
mezclas de auriculares y exportes (PDF, Excel con el ruteo y sesión del DAW lista para grabar).

El plan se guarda como documento en `rediseno_datos` (tipo `plan_grabacion`, id = canción): sin migraciones.
Nada toca archivos del usuario: los exportes son archivos nuevos y la sesión del DAW se crea
en la carpeta de la etapa Grabación de la canción, con un nombre que no pisa otro.
"""
import io
import json
import re
import uuid
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

from flask import jsonify, request, send_file

from management import required_row
from metadata_export import pdf_text, render_pdf, text_width
from units import khz
from redesign import doc_get, doc_list, doc_put

KIND = 'plan_grabacion'
CANVAS = (1000, 620)

# Técnicas de microfonía. dx/dy en centímetros respecto del punto de la fuente; ang en grados (0 = hacia arriba).
TECHNIQUES = {
    'puntual': dict(nombre='Puntual (cercano)', mics=[dict(et='', dx=0, dy=0, ang=0)], patron='Cardioide',
                    desc='Un micrófono cerca de la fuente (de 5 cm a 30 cm). Máxima definición y aislamiento; poca sala.'),
    'doble': dict(nombre='Doble micrófono', mics=[dict(et='A', dx=-6, dy=0, ang=0), dict(et='B', dx=6, dy=0, ang=0)], patron='',
                  desc='Dos micrófonos distintos sobre la misma fuente (por ejemplo condensador + cinta) para elegir o combinar. Cuidar la fase.'),
    'xy': dict(nombre='Estéreo XY', mics=[dict(et='L', dx=0, dy=0, ang=-45), dict(et='R', dx=0, dy=0, ang=45)], patron='Cardioide',
               desc='Par coincidente: cápsulas una sobre otra a 90°. Imagen estéreo estable y sin problemas de fase en mono.'),
    'ortf': dict(nombre='ORTF', mics=[dict(et='L', dx=-8.5, dy=0, ang=-55), dict(et='R', dx=8.5, dy=0, ang=55)], patron='Cardioide',
                 desc='Par casi coincidente: cápsulas separadas 17 cm y abiertas 110°. Más amplitud y aire que XY.'),
    'nos': dict(nombre='NOS', mics=[dict(et='L', dx=-15, dy=0, ang=-45), dict(et='R', dx=15, dy=0, ang=45)], patron='Cardioide',
                desc='Par casi coincidente holandés: 30 cm de separación y 90° de apertura.'),
    'ab': dict(nombre='Par espaciado A/B', mics=[dict(et='L', dx=-30, dy=0, ang=0), dict(et='R', dx=30, dy=0, ang=0)], patron='Omnidireccional',
               desc='Dos micrófonos paralelos separados (40 cm a varios metros). Mucho espacio; revisar la compatibilidad en mono (regla 3:1).'),
    'ms': dict(nombre='Mid-Side (M/S)', mics=[dict(et='M', dx=0, dy=0, ang=0), dict(et='S', dx=0, dy=0, ang=90)], patron='Cardioide + figura 8',
               desc='Un cardioide al frente (Mid) y una figura 8 de costado (Side). Se decodifica en el DAW (S duplicado con fase invertida); el ancho se ajusta después.'),
    'blumlein': dict(nombre='Blumlein', mics=[dict(et='L', dx=0, dy=0, ang=-45), dict(et='R', dx=0, dy=0, ang=45)], patron='Figura 8',
                     desc='Dos figura 8 coincidentes a 90°. Imagen muy natural; también capta la sala por detrás.'),
    'decca': dict(nombre='Árbol Decca', mics=[dict(et='L', dx=-100, dy=0, ang=-30), dict(et='C', dx=0, dy=-75, ang=0), dict(et='R', dx=100, dy=0, ang=30)],
                  patron='Omnidireccional', desc='Tres omnis en T (unos 2 m entre L y R, el central adelantado). Clásico para orquesta y ensambles.'),
    'glyn_johns': dict(nombre='Glyn Johns (batería)', mics=[dict(et='OH', dx=0, dy=-60, ang=180), dict(et='Lat', dx=90, dy=20, ang=-80)], patron='Cardioide',
                       desc='Un overhead sobre el redoblante y otro al costado del tom de piso, a la misma distancia del redoblante. Se suman bombo y redoblante cercanos.'),
    'recorderman': dict(nombre='Recorderman (batería)', mics=[dict(et='OH1', dx=-20, dy=-60, ang=160), dict(et='OH2', dx=60, dy=30, ang=-110)], patron='Cardioide',
                        desc='Dos overheads equidistantes del bombo y del redoblante (se mide con un cable). Buena imagen con pocos micrófonos.'),
    'spaced_oh': dict(nombre='Overheads espaciados', mics=[dict(et='OH L', dx=-60, dy=-50, ang=180), dict(et='OH R', dx=60, dy=-50, ang=180)], patron='Cardioide',
                      desc='Par A/B sobre los platillos de la batería.'),
    'ambiente': dict(nombre='Ambiente / sala', mics=[dict(et='Amb L', dx=-80, dy=150, ang=180), dict(et='Amb R', dx=80, dy=150, ang=180)], patron='Omnidireccional',
                     desc='Micrófonos lejos de la fuente para captar la sala. Se mezclan por debajo de los cercanos.'),
    'piano_cola': dict(nombre='Piano de cola (par interno)', mics=[dict(et='Graves', dx=-35, dy=-20, ang=0), dict(et='Agudos', dx=35, dy=-20, ang=0)], patron='Cardioide',
                       desc='Par dentro de la cola, sobre graves y agudos a una distancia de 20 cm a 30 cm de las cuerdas, con la tapa abierta.'),
    'di': dict(nombre='Caja directa (DI)', mics=[dict(et='DI', dx=0, dy=0, ang=0)], patron='—',
               desc='Señal de línea del instrumento (bajo, teclado, guitarra) por caja directa. No lleva micrófono; phantom solo si la DI es activa.'),
    'di_estereo': dict(nombre='Caja directa estéreo (DI L/R)', mics=[dict(et='L', dx=-6, dy=0, ang=0), dict(et='R', dx=6, dy=0, ang=0)], patron='—',
                       desc='Dos canales de línea, izquierdo y derecho, para teclados, sintes, pistas o pedaleras estéreo. Cada lado va a una caja directa (o a una DI doble). No lleva micrófono.'),
}
# Micrófonos comunes: tipo, patrón y si necesita phantom. Las cintas pasivas NO llevan 48 V.
MICS = {
    'SHURE SM57': ('Dinámico', 'Cardioide', False), 'SHURE SM58': ('Dinámico', 'Cardioide', False), 'SHURE SM7B': ('Dinámico', 'Cardioide', False),
    'SHURE BETA 52A': ('Dinámico', 'Supercardioide', False), 'SHURE BETA 57A': ('Dinámico', 'Supercardioide', False), 'SHURE BETA 91A': ('Condensador', 'Semicardioide', True),
    'SHURE KSM32': ('Condensador', 'Cardioide', True), 'SHURE KSM44': ('Condensador', 'Multipatrón', True), 'SENNHEISER MD 421': ('Dinámico', 'Cardioide', False),
    'SENNHEISER E609': ('Dinámico', 'Supercardioide', False), 'SENNHEISER E602': ('Dinámico', 'Cardioide', False), 'SENNHEISER E604': ('Dinámico', 'Cardioide', False),
    'SENNHEISER E906': ('Dinámico', 'Supercardioide', False), 'SENNHEISER MD 441': ('Dinámico', 'Supercardioide', False), 'ELECTRO-VOICE RE20': ('Dinámico', 'Cardioide', False),
    'AKG D112': ('Dinámico', 'Cardioide', False), 'AKG C414': ('Condensador', 'Multipatrón', True), 'AKG C3000': ('Condensador', 'Cardioide', True),
    'AKG C1000': ('Condensador', 'Cardioide', True), 'AKG C451': ('Condensador', 'Cardioide', True), 'AKG C214': ('Condensador', 'Cardioide', True),
    'NEUMANN U87': ('Condensador', 'Multipatrón', True), 'NEUMANN U47': ('Condensador', 'Multipatrón', True), 'NEUMANN TLM 103': ('Condensador', 'Cardioide', True),
    'NEUMANN KM184': ('Condensador', 'Cardioide', True), 'NEUMANN TLM 102': ('Condensador', 'Cardioide', True), 'RODE NT1-A': ('Condensador', 'Cardioide', True),
    'RODE NT5': ('Condensador', 'Cardioide', True), 'RODE NT2-A': ('Condensador', 'Multipatrón', True), 'RODE K2': ('Condensador (válvulas)', 'Multipatrón', False),
    'AUDIO-TECHNICA AT2020': ('Condensador', 'Cardioide', True), 'AUDIO-TECHNICA AT4040': ('Condensador', 'Cardioide', True), 'AUDIO-TECHNICA AT4050': ('Condensador', 'Multipatrón', True),
    'OKTAVA MK-012': ('Condensador', 'Cardioide', True), 'BEHRINGER C-2': ('Condensador', 'Cardioide', True), 'BEHRINGER B-1': ('Condensador', 'Cardioide', True),
    'ROYER R-121': ('Cinta', 'Figura 8', False), 'COLES 4038': ('Cinta', 'Figura 8', False), 'PBM R1': ('Cinta', 'Figura 8', False),
    'AEA R84': ('Cinta', 'Figura 8', False), 'BEYERDYNAMIC M160': ('Cinta', 'Hipercardioide', False), 'BEYERDYNAMIC M88': ('Dinámico', 'Hipercardioide', False),
    'SONTRONICS STC-2': ('Condensador', 'Cardioide', True), 'WARM AUDIO WA-87': ('Condensador', 'Multipatrón', True), 'DPA 4099': ('Condensador', 'Supercardioide', True),
}
ROOM_KINDS = ('Sala', 'Control', 'Aislación', 'Otro')
EQUIP_KINDS = ('consola', 'pc', 'interfaz', 'patchbay', 'stagebox', 'auriculares', 'musico', 'cantante', 'guitarrista', 'bajista', 'tecladista',
               'violinista', 'violista', 'chelista', 'contrabajista', 'trompetista', 'trombonista', 'saxofonista', 'flautista', 'clarinetista', 'percusionista',
               'bateria', 'piano', 'piano_vertical', 'teclado', 'amplificador', 'amp_bajo', 'monitor', 'monitor_piso', 'atril', 'silla', 'tarima', 'otro')
EQUIP_LABELS = dict(consola='Consola', pc='Computadora', interfaz='Interfaz', patchbay='Patchbay', stagebox='Stagebox', auriculares='Auriculares',
                    musico='Músico', cantante='Cantante', guitarrista='Guitarrista', bajista='Bajista', tecladista='Tecladista',
                    violinista='Violinista', violista='Violista', chelista='Violonchelista', contrabajista='Contrabajista', trompetista='Trompetista', trombonista='Trombonista', saxofonista='Saxofonista', flautista='Flautista', clarinetista='Clarinetista', percusionista='Percusionista',
                    bateria='Batería', piano='Piano de cola', piano_vertical='Piano vertical', teclado='Teclado', amplificador='Amplificador de guitarra',
                    amp_bajo='Amplificador de bajo', monitor='Monitores de estudio', monitor_piso='Monitor de piso', atril='Atril', silla='Silla', tarima='Tarima', otro='Otro')
# Lo que se dibuja como ilustración vista desde arriba (músicos, instrumentos y muebles); el resto son equipos de la cadena de señal.
STAGE_KINDS = ('musico', 'cantante', 'guitarrista', 'bajista', 'tecladista', 'violinista', 'violista', 'chelista', 'contrabajista', 'trompetista', 'trombonista', 'saxofonista', 'flautista', 'clarinetista', 'percusionista', 'bateria', 'piano', 'piano_vertical', 'teclado', 'amplificador', 'amp_bajo',
               'monitor_piso', 'atril', 'silla', 'tarima')
CONN_KINDS = ('Señal', 'Línea', 'Auriculares', 'Digital', 'Alimentación')
LIMITS = dict(salas=12, equipos=80, fuentes=128, mezclas=16, pistas_extra=16, conexiones=200)


def clip(value, size=120):
    return (value if isinstance(value, str) else str(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else '')[:size].strip()


def num(value, low, high, default=0.0):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, value)) if value == value else default


def ident(value):
    value = clip(value, 40)
    return value if re.fullmatch(r'[A-Za-z0-9_-]{1,40}', value) else uuid.uuid4().hex[:12]


def clean_plan(data):
    """Normaliza el plan que manda la interfaz: tipos, rangos y tamaños acotados."""
    if not isinstance(data, dict):
        raise ValueError('Plan inválido.')
    items = lambda key: [x for x in (data.get(key) if isinstance(data.get(key), list) else []) if isinstance(x, dict)][:LIMITS[key]]
    rooms = [dict(id=ident(r.get('id')), nombre=clip(r.get('nombre'), 60) or 'Sala', tipo=clip(r.get('tipo'), 20) if clip(r.get('tipo'), 20) in ROOM_KINDS else 'Sala',
                  x=num(r.get('x'), 0, CANVAS[0] - 40, 20), y=num(r.get('y'), 0, CANVAS[1] - 40, 20), w=num(r.get('w'), 60, CANVAS[0], 300),
                  h=num(r.get('h'), 60, CANVAS[1], 220), color=clip(r.get('color'), 7) if re.fullmatch(r'#[0-9a-fA-F]{6}', clip(r.get('color'), 7)) else '#5AA7FF',
                  cables=clip(r.get('cables'), 40)) for r in items('salas')]
    room_ids = {r['id'] for r in rooms}
    gear = [dict(id=ident(e.get('id')), tipo=e.get('tipo') if e.get('tipo') in EQUIP_KINDS else 'otro', nombre=clip(e.get('nombre'), 60),
                 x=num(e.get('x'), 0, CANVAS[0], 100), y=num(e.get('y'), 0, CANVAS[1], 100), sala=e.get('sala') if e.get('sala') in room_ids else '',
                 entradas=clip(e.get('entradas'), 40), salida=clip(e.get('salida'), 40), rot=num(e.get('rot'), -360, 360, 0),
                 w=num(e.get('w'), 40, 900, 120), h=num(e.get('h'), 30, 600, 80),   # tamaño de la tarima
                 mezcla=clip(e.get('mezcla'), 40)) for e in items('equipos')]
    sources = []
    for s in items('fuentes'):
        tech = s.get('tecnica') if s.get('tecnica') in TECHNIQUES else 'puntual'
        sources.append(dict(id=ident(s.get('id')), grupo=clip(s.get('grupo'), 40), canal=int(num(s.get('canal'), 0, 512, 0)), fuente=clip(s.get('fuente'), 60),
                            etiqueta=clip(s.get('etiqueta'), 12), tecnica=tech, mic=clip(s.get('mic'), 60), tipo=clip(s.get('tipo'), 30), patron=clip(s.get('patron'), 30),
                            phantom=bool(s.get('phantom')), patchbay=clip(s.get('patchbay'), 12), preamp=clip(s.get('preamp'), 40), sala=s.get('sala') if s.get('sala') in room_ids else '',
                            x=num(s.get('x'), 0, CANVAS[0], 500), y=num(s.get('y'), 0, CANVAS[1], 300), ang=num(s.get('ang'), -360, 360, 0),
                            aporta=clip(s.get('aporta'), 20) if clip(s.get('aporta'), 20) in ('', 'Estudio', 'Productor') else '', notas=clip(s.get('notas'), 300)))
    source_ids = {s['id'] for s in sources}
    mixes = [dict(id=ident(m.get('id')), nombre=clip(m.get('nombre'), 40) or 'Mezcla', salida=clip(m.get('salida'), 30),
                  envios=[x for x in (m.get('envios') if isinstance(m.get('envios'), list) else []) if x in source_ids or x in ('click', 'guia')][:160])
             for m in items('mezclas')]
    extras = [dict(nombre=clip(t.get('nombre'), 40), salida=clip(t.get('salida'), 30)) for t in items('pistas_extra') if clip(t.get('nombre'), 40)]
    mix_ids = {m['id'] for m in mixes}
    for e in gear:
        if e['mezcla'] not in mix_ids:
            e['mezcla'] = ''
    # Conexiones hechas a mano: de un micrófono o equipo a otro equipo (patchbay, consola, auriculares…).
    gear_ids, ends = {e['id'] for e in gear}, {e['id'] for e in gear} | source_ids
    links = [dict(id=ident(c.get('id')), desde=c.get('desde'), hasta=c.get('hasta'), tipo=c.get('tipo') if c.get('tipo') in CONN_KINDS else 'Señal',
                  punto=clip(c.get('punto'), 24), nota=clip(c.get('nota'), 80))
             for c in items('conexiones') if c.get('desde') in ends and c.get('hasta') in gear_ids and c.get('desde') != c.get('hasta')]
    return dict(version=1, titulo=clip(data.get('titulo'), 120), fecha=clip(data.get('fecha'), 20), estudio=clip(data.get('estudio'), 120),
                frecuencia=int(num(data.get('frecuencia'), 44100, 192000, 48000)), bits=int(num(data.get('bits'), 16, 32, 24)),
                modo='overdubs' if data.get('modo') == 'overdubs' else 'simultanea', tempo=num(data.get('tempo'), 20, 400, 120),
                notas=clip(data.get('notas'), 3000), salas=rooms, equipos=gear, fuentes=sources, mezclas=mixes, pistas_extra=extras, conexiones=links)


def ordered_sources(plan):
    return sorted(plan['fuentes'], key=lambda s: (s['canal'] or 9999, s['fuente'].lower()))


def room_of(plan, identity):
    return next((r for r in plan['salas'] if r['id'] == identity), None)


def source_label(s):
    return ' - '.join(x for x in (s['fuente'], s['etiqueta'] and f"({s['etiqueta']})") if x) or 'Fuente'


def phantom_warnings(plan):
    out = []
    for s in ordered_sources(plan):
        kind = (s['tipo'] or MICS.get(s['mic'].upper(), ('',))[0]).lower()
        if 'cinta' in kind and s['phantom']:
            out.append(f"Canal {s['canal']}: {s['mic']} es de cinta y está marcado con 48 V. Revisalo: el phantom puede dañarlo.")
        elif 'cinta' in kind:
            out.append(f"NO poner phantom power al canal {s['canal'] or '—'} ({s['mic']}, cinta).")
    return out


def connections(plan):
    """Cada micrófono va al patchbay o stagebox de su sala; si no hay, directo a la consola (o la interfaz).
    Lo que el productor conectó a mano manda: ese micrófono o equipo ya no lleva el cable automático."""
    gear = plan['equipos']
    manual = plan.get('conexiones', [])
    wired = {c['desde'] for c in manual}
    hub = next((e for e in gear if e['tipo'] == 'consola'), None) or next((e for e in gear if e['tipo'] == 'interfaz'), None)
    lines = []
    for s in plan['fuentes']:
        if s['id'] in wired:
            continue
        patch = next((e for e in gear if e['tipo'] in ('patchbay', 'stagebox') and e['sala'] and e['sala'] == s['sala']), None)
        target = patch or hub
        if target:
            lines.append((s, target))
    manual_targets = {c['hasta'] for c in manual}
    trunks = [(e, hub) for e in gear if hub and e is not hub and e['tipo'] in ('patchbay', 'stagebox') and e['id'] not in wired
              and (any(t is e for _, t in lines) or e['id'] in manual_targets)]
    pc = next((e for e in gear if e['tipo'] == 'pc'), None)
    pc_link = (hub, pc) if hub and pc and hub['id'] not in wired else None
    return lines, trunks, pc_link


def manual_links(plan):
    by_id = {x['id']: x for x in plan['equipos'] + plan['fuentes']}
    return [(by_id[c['desde']], by_id[c['hasta']], c) for c in plan.get('conexiones', []) if c['desde'] in by_id and c['hasta'] in by_id]


def all_links(plan):
    """Todas las conexiones para la hoja «Conexiones»: las automáticas y las hechas a mano."""
    name = lambda x: source_label(x) + (f" ({x['mic']})" if x.get('mic') else '') if 'fuente' in x else (x['nombre'] or EQUIP_LABELS[x['tipo']])
    lines, trunks, pc_link = connections(plan)
    rows = [(name(s), name(t), 'Señal', s['patchbay'] or '', 'Automática', '') for s, t in lines]
    rows += [(name(a), name(b), 'Línea', '', 'Automática', '') for a, b in trunks]
    if pc_link:
        rows.append((name(pc_link[0]), name(pc_link[1]), 'Digital', '', 'Automática', ''))
    manual_hp = {c['hasta'] for c in plan.get('conexiones', [])}
    hub = pc_link[0] if pc_link else next((e for e in plan['equipos'] if e['tipo'] in ('consola', 'interfaz')), None)
    if hub:
        rows += [(name(hub), name(e), 'Auriculares', e['salida'], 'Automática', '') for e in plan['equipos'] if e['tipo'] == 'auriculares' and e['id'] not in manual_hp]
    rows += [(name(a), name(b), c['tipo'], c['punto'], 'Manual', c['nota']) for a, b, c in manual_links(plan)]
    return rows


# ── Excel (.xlsx sin dependencias) ──
def _col(n):
    out = ''
    while n:
        n, r = divmod(n - 1, 26)
        out = chr(65 + r) + out
    return out


class Sheet:
    def __init__(self, name, widths):
        self.name, self.widths, self.rows, self.merges = name[:31], widths, {}, []

    def put(self, row, col, value, style=0):
        self.rows.setdefault(row, {})[col] = (value, style)

    def merge(self, r1, c1, r2, c2):
        if (r1, c1) != (r2, c2):
            self.merges.append(f'{_col(c1)}{r1}:{_col(c2)}{r2}')

    def xml(self):
        cols = ''.join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(self.widths, 1))
        rows = []
        for r in sorted(self.rows):
            cells = []
            for c in sorted(self.rows[r]):
                value, style = self.rows[r][c]
                ref = f'{_col(c)}{r}'
                if isinstance(value, (int, float)) and not isinstance(value, bool):
                    cells.append(f'<c r="{ref}" s="{style}"><v>{value}</v></c>')
                else:
                    cells.append(f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{escape(str(value))}</t></is></c>')
            rows.append(f'<row r="{r}">{"".join(cells)}</row>')
        merges = f'<mergeCells count="{len(self.merges)}">' + ''.join(f'<mergeCell ref="{m}"/>' for m in self.merges) + '</mergeCells>' if self.merges else ''
        return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                f'<cols>{cols}</cols><sheetData>{"".join(rows)}</sheetData>{merges}</worksheet>')


STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font>'
          '<font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFC0392B"/><name val="Calibri"/></font></fonts>'
          '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/></patternFill></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF4F3"/></patternFill></fill></fills>'
          '<borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders>'
          '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7">'
          '<xf/>'                                                                                                    # 0 normal
          '<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'  # 1 encabezado
          '<xf fontId="2" applyFont="1"/>'                                                                           # 2 título
          '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'   # 3 celda centrada
          '<xf fontId="1" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'  # 4 grupo
          '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'     # 5 celda texto
          '<xf fontId="3" applyFont="1" applyAlignment="1"><alignment wrapText="1"/></xf>'                           # 6 advertencia
          '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')


def build_xlsx(plan, song_title):
    sources = ordered_sources(plan)
    mixes = plan['mezclas']
    room_name = lambda s: (room_of(plan, s['sala']) or {}).get('nombre', 'Sin sala')

    def grouped(sheet, rows, start, col):
        """Agrupa filas consecutivas de la misma sala en una celda combinada, como la planilla original."""
        r, i = start, 0
        while i < len(rows):
            j = i
            while j + 1 < len(rows) and room_name(rows[j + 1]) == room_name(rows[i]):
                j += 1
            room = room_of(plan, rows[i]['sala']) or {}
            label = room_name(rows[i]) + (f"\n{room['cables']}" if room.get('cables') else '')
            sheet.put(r + i, col, label, 4)
            sheet.merge(r + i, col, r + j, col)
            i = j + 1

    # Hoja 1 · Consola
    consola = Sheet('Consola', [16, 9, 22, 10, 20, 13, 6, 14] + [12] * max(1, len(mixes)))
    consola.put(1, 1, f'01. RUTEO DE CONSOLA · {song_title}', 2)
    head = ['Cables input', 'Canal consola', 'Fuente sonora', 'Patchbay', 'Micrófono', 'Tipo', '48 V', 'Salida'] + [m['nombre'] + (f"\n{m['salida']}" if m['salida'] else '') for m in mixes]
    if mixes:
        consola.put(2, 9, 'Envíos a mezclas de auriculares', 1); consola.merge(2, 9, 2, 8 + len(mixes))
    for c, h in enumerate(head, 1):
        consola.put(3, c, h, 1)
    for i, s in enumerate(sources):
        r = 4 + i
        for c, v in enumerate([s['canal'] or '', source_label(s), s['patchbay'] or '', s['mic'] or ('DI' if s['tecnica'].startswith('di') else ''),
                               s['tipo'], 'Sí' if s['phantom'] else '—', '-'], 2):
            consola.put(r, c, v, 3 if c in (2, 4, 7, 8) else 5)
        for k, m in enumerate(mixes):
            consola.put(r, 9 + k, 1 if s['id'] in m['envios'] else '', 3)
    grouped(consola, sources, 4, 1)
    r = 5 + len(sources)
    for warning in phantom_warnings(plan):
        consola.put(r, 2, warning, 6); consola.merge(r, 2, r, 8); r += 1
    if plan['notas']:
        consola.put(r + 1, 1, 'Notas:', 1); consola.put(r + 2, 2, plan['notas'], 5); consola.merge(r + 2, 2, r + 4, 8)

    # Hoja 2 · DAW
    daw = Sheet('DAW', [16, 8, 24, 8, 16, 20] + [12] * max(1, len(mixes)))
    daw.put(1, 1, f"FRECUENCIA DE MUESTREO: {khz(plan['frecuencia'])} · {plan['bits']} bits · {'grabación simultánea' if plan['modo'] == 'simultanea' else 'overdubs'}", 2)
    daw.put(2, 1, '01. PISTAS Y ENVÍOS', 1); daw.merge(2, 1, 2, 6)
    for c, h in enumerate(['Fuente', 'N.º pista', 'Nombre pista', 'Input', 'Salida', 'Micrófono'] + [m['nombre'] for m in mixes], 1):
        daw.put(3, c, h, 1)
    row, track = 4, 1
    for extra in plan['pistas_extra']:
        daw.put(row, 1, 'DAW', 4)
        for c, v in enumerate([track, extra['nombre'], '—', extra['salida'] or 'Control Room', ''], 2):
            daw.put(row, c, v, 3 if c in (2, 4) else 5)
        key = 'click' if 'clic' in extra['nombre'].lower() else 'guia' if 'gu' in extra['nombre'].lower() else ''
        for k, m in enumerate(mixes):
            daw.put(row, 7 + k, 1 if key and key in m['envios'] else '', 3)
        row += 1; track += 1
    start = row
    for s in sources:
        name = source_label(s) + (f" - {s['mic']}" if s['mic'] else '')
        for c, v in enumerate([track, name, s['canal'] or '', 'Control Room', s['mic']], 2):
            daw.put(row, c, v, 3 if c in (2, 4) else 5)
        for k, m in enumerate(mixes):
            daw.put(row, 7 + k, 1 if s['id'] in m['envios'] else '', 3)
        row += 1; track += 1
    grouped(daw, sources, start, 1)
    row += 1
    daw.put(row, 1, '02. CONEXIONES DE AUDIO', 1); daw.merge(row, 1, row, 6); row += 1
    for c, h in enumerate(['Entrada', 'Tipo', 'Puerto / canal', '', 'Salida (mezcla)', 'Puerto'], 1):
        daw.put(row, c, h, 1)
    row += 1
    outs = [(m['nombre'], m['salida'] or '—') for m in mixes]
    for i in range(max(len(sources), len(outs))):
        if i < len(sources):
            s = sources[i]
            daw.put(row + i, 1, f"Mono In {s['canal'] or i + 1}", 5); daw.put(row + i, 2, 'Mono', 3); daw.put(row + i, 3, source_label(s), 5)
        if i < len(outs):
            daw.put(row + i, 5, outs[i][0], 5); daw.put(row + i, 6, outs[i][1], 3)

    # Hoja 3 · Rider de micrófonos (por sala)
    rider = Sheet('Rider micrófonos', [6, 12, 22, 22, 14, 8, 48])
    r = 1
    by_room = {}
    for s in sources:
        by_room.setdefault(room_name(s), []).append(s)
    for n, (room, rows) in enumerate(by_room.items(), 1):
        rider.put(r, 1, f'{n:02d}. {room.upper()}', 2); r += 1
        for c, h in enumerate(['', 'Patchbay', 'Fuente', 'Técnica', 'Micrófono', '48 V', 'Ubicación y notas'], 1):
            if h:
                rider.put(r, c, h, 1)
        r += 1
        for s in rows:
            tech = TECHNIQUES[s['tecnica']]
            note = s['notas'] or tech['desc']
            for c, v in enumerate([s['patchbay'] or s['canal'] or '', source_label(s), tech['nombre'] + (f" ({s['etiqueta']})" if s['etiqueta'] else ''),
                                   s['mic'], 'Sí' if s['phantom'] else '—', note], 2):
                rider.put(r, c, v, 3 if c in (2, 6) else 5)
            r += 1
        r += 1
    # Hoja 4 · Conexiones (automáticas y a mano), para armar el estudio cable por cable
    wiring = Sheet('Conexiones', [30, 30, 13, 14, 12, 34])
    wiring.put(1, 1, f'04. CONEXIONES · {song_title}', 2)
    for c, h in enumerate(['Desde', 'Hacia', 'Tipo', 'Punto / bus', 'Origen', 'Nota'], 1):
        wiring.put(2, c, h, 1)
    for i, row in enumerate(all_links(plan)):
        for c, v in enumerate(row, 1):
            wiring.put(3 + i, c, v, 3 if c in (3, 4, 5) else 5)
    sheets = (consola, daw, rider, wiring)
    files = {'[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
             '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
             '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
             + ''.join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(1, len(sheets) + 1))
             + '</Types>',
             '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
             'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
             'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
             + ''.join(f'<sheet name={quoteattr(sh.name)} sheetId="{i}" r:id="rId{i}"/>' for i, sh in enumerate(sheets, 1)) + '</sheets></workbook>',
             'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             + ''.join(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in range(1, len(sheets) + 1))
             + f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
             'xl/styles.xml': STYLES}
    for i, sh in enumerate(sheets, 1):
        files[f'xl/worksheets/sheet{i}.xml'] = sh.xml()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as package:
        for name, content in files.items():
            package.writestr(name, content)
    return buffer.getvalue()


# ── PDF: planta en vector + input list + técnicas ──
def _rgb(hex_color, mix=0.0):
    value = hex_color.lstrip('#')
    r, g, b = (int(value[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return tuple(round(c + (1 - c) * mix, 3) for c in (r, g, b))


def plan_drawing(plan, width):
    """Operaciones PDF del plano (origen abajo a la izquierda del recuadro)."""
    import math
    k = width / CANVAS[0]
    height = CANVAS[1] * k
    X = lambda x: x * k
    Y = lambda y: height - y * k
    ops = [f'0.85 0.85 0.85 RG 0.6 w 0 0 {width:.1f} {height:.1f} re S']

    def text(x, y, value, size=7, bold=False, color=(0.1, 0.1, 0.12)):
        ops.append(f'BT /{"F2" if bold else "F1"} {size} Tf {color[0]} {color[1]} {color[2]} rg {x:.1f} {y:.1f} Td ({pdf_text(value).decode("latin-1")}) Tj ET')
    for room in plan['salas']:
        fill, line = _rgb(room['color'], 0.82), _rgb(room['color'], 0.1)
        ops.append(f'{fill[0]} {fill[1]} {fill[2]} rg {line[0]} {line[1]} {line[2]} RG 1 w {X(room["x"]):.1f} {Y(room["y"] + room["h"]):.1f} {X(room["w"]):.1f} {room["h"] * k:.1f} re B')
        text(X(room['x']) + 4, Y(room['y']) - 10, room['nombre'].upper(), 8, True, line)
    lines, trunks, pc_link = connections(plan)
    cable = lambda a, b, color, dash='': ops.append(f'{color[0]} {color[1]} {color[2]} RG 0.8 w {dash} {X(a[0]):.1f} {Y(a[1]):.1f} m {X(b[0]):.1f} {Y(b[1]):.1f} l S [] 0 d')
    for s, target in lines:
        room = room_of(plan, s['sala'])
        cable((s['x'], s['y']), (target['x'], target['y']), _rgb(room['color'] if room else '#C0392B', 0.0))
    for patch, hub in trunks:
        cable((patch['x'], patch['y']), (hub['x'], hub['y']), (0.2, 0.2, 0.2), '[3 2] 0 d')
    if pc_link:
        cable((pc_link[0]['x'], pc_link[0]['y']), (pc_link[1]['x'], pc_link[1]['y']), (0.1, 0.1, 0.1))
    hub = pc_link[0] if pc_link else next((e for e in plan['equipos'] if e['tipo'] in ('consola', 'interfaz')), None)
    manual_hp = {c['hasta'] for c in plan.get('conexiones', [])}
    for e in plan['equipos']:
        if e['tipo'] == 'auriculares' and hub and e['id'] not in manual_hp:
            cable((hub['x'], hub['y']), (e['x'], e['y']), (0.55, 0.36, 0.85), '[2 2] 0 d')
    for a, b, c in manual_links(plan):
        color = (0.55, 0.36, 0.85) if c['tipo'] == 'Auriculares' else (0.1, 0.45, 0.4)
        cable((a['x'], a['y']), (b['x'], b['y']), color)
    for e in plan['equipos']:
        label = e['nombre'] or EQUIP_LABELS[e['tipo']]
        w = max(34, text_width(label, 6.5) + 8)
        ops.append(f'1 1 1 rg 0.25 0.25 0.28 RG 0.8 w {X(e["x"]) - w / 2:.1f} {Y(e["y"]) - 7:.1f} {w:.1f} 14 re B')
        text(X(e['x']) - w / 2 + 4, Y(e['y']) - 2.5, label, 6.5, e['tipo'] in ('consola', 'pc'))
    for s in plan['fuentes']:
        cx, cy = X(s['x']), Y(s['y'])
        angle = math.radians(s['ang'])
        dx, dy = math.sin(angle) * 9, math.cos(angle) * 9
        ops.append(f'0.1 0.1 0.12 RG 1.2 w {cx:.1f} {cy:.1f} m {cx + dx:.1f} {cy + dy:.1f} l S')
        ops.append(f'0.12 0.12 0.14 rg {cx - 3.2:.1f} {cy - 3.2:.1f} 6.4 6.4 re f')
        text(cx + 5, cy - 9, str(s['canal'] or '?'), 6.5, True, (0.75, 0.15, 0.12))
    return height + 2, ops


def build_pdf(plan, song_title, artist):
    width = 595 - 100
    blocks = [('kicker', 'Plan de grabación'), ('title', song_title), ('small', ' · '.join(x for x in (
        artist, plan['estudio'], plan['fecha'], f"{khz(plan['frecuencia'])} / {plan['bits']} bits",
        'grabación simultánea' if plan['modo'] == 'simultanea' else 'overdubs') if x)), ('h', 'Planta y conexiones')]
    if plan['salas'] or plan['equipos'] or plan['fuentes']:
        blocks.append(('raw', plan_drawing(plan, width)))
        blocks.append(('small', 'Cada cuadrado es un micrófono con su canal (en rojo) y hacia dónde apunta. Las líneas de color van al patchbay o stagebox de cada sala; '
                                'las punteadas grises, del patchbay a la consola; las violetas, a las mezclas de auriculares.'))
    for warning in phantom_warnings(plan):
        blocks.append(('warn', warning))
    sources = ordered_sources(plan)
    blocks += [('break', None), ('h', 'Input list'),
               ('table', (['Canal', 'Fuente', 'Técnica', 'Micrófono', 'Tipo', '48 V', 'Sala', 'Patch'],
                          [[str(s['canal'] or ''), source_label(s), TECHNIQUES[s['tecnica']]['nombre'], s['mic'] or '—', s['tipo'] or '—',
                            'Sí' if s['phantom'] else '—', (room_of(plan, s['sala']) or {}).get('nombre', '—'), s['patchbay'] or '—'] for s in sources],
                          [5, 15, 13, 14, 12, 5, 10, 5]))]
    if plan['mezclas']:
        names = {s['id']: source_label(s) + (f" ({s['mic']})" if s['mic'] else '') for s in sources}
        names.update(click='Click', guia='Guía')
        blocks.append(('h', 'Mezclas de auriculares (envíos)'))
        blocks.append(('kv', [(f"{m['nombre']}" + (f" · {m['salida']}" if m['salida'] else ''), ', '.join(names.get(x, x) for x in m['envios']) or 'sin envíos')
                              for m in plan['mezclas']]))
    used = []
    for s in sources:
        if s['tecnica'] not in used:
            used.append(s['tecnica'])
    if used:
        blocks.append(('h', 'Técnicas de microfonía'))
        for key in used:
            tech = TECHNIQUES[key]
            blocks.append(('h2', f"{tech['nombre']}" + (f" · {tech['patron']}" if tech['patron'] not in ('', '—') else '')))
            blocks.append(('p', tech['desc']))
            notes = [f"{source_label(s)}: {s['notas']}" for s in sources if s['tecnica'] == key and s['notas']]
            for note in notes:
                blocks.append(('small', note))
    if plan['notas']:
        blocks += [('h', 'Notas'), ('p', plan['notas'])]
    return render_pdf(blocks, f'Plan de grabación · {song_title}')


# ── Sesiones del DAW ──
def _reaper_color(hex_color):
    value = hex_color.lstrip('#')
    r, g, b = int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)
    return 0x1000000 | (b << 16) | (g << 8) | r


def _out_index(text):
    """«Bus 3 y 4», «11/12», «11-12» → índice 0 de la primera salida (estéreo). Vacío si no hay número."""
    found = re.findall(r'\d+', text or '')
    return int(found[0]) - 1 if found else None


def daw_tracks(plan):
    tracks = [dict(nombre=e['nombre'], canal=None, color='#8A8A94', key='click' if 'clic' in e['nombre'].lower() else 'guia' if 'gu' in e['nombre'].lower() else '')
              for e in plan['pistas_extra']]
    for s in ordered_sources(plan):
        room = room_of(plan, s['sala']) or {}
        name = source_label(s) + (f" - {s['mic']}" if s['mic'] else '')
        tracks.append(dict(nombre=name, canal=s['canal'] or None, color=room.get('color', '#5AA7FF'), key=s['id'], sala=room.get('nombre', '')))
    return tracks


def fl_track_sheet(plan, title):
    """Guía para armar la grabación en FL Studio: el formato .flp es binario y cerrado, así que se crea el proyecto
    desde una plantilla nativa de FL y se acompaña con la lista de inserts del mixer, entradas y envíos a auriculares."""
    tracks = daw_tracks(plan)
    lines = [f'{title} · plan de grabación de AudioTaller', f"Tempo {plan['tempo']:g} BPM · {plan['frecuencia']} Hz", '',
             'MIXER DE FL STUDIO (Insert · Nombre · Entrada de audio)']
    for index, t in enumerate(tracks, 1):
        lines.append(f"Insert {index:>2} · {t['nombre']} · " + (f"Entrada {t['canal']}" if t['canal'] else 'sin entrada (pista de referencia)'))
    if plan['mezclas']:
        lines += ['', 'MEZCLAS DE AURICULARES (un insert por mezcla, con envíos pre-fader desde cada pista)']
        for index, m in enumerate(plan['mezclas'], len(tracks) + 1):
            sends = [t['nombre'] for t in tracks if t['key'] and t['key'] in m['envios']]
            lines.append(f"Insert {index:>2} · AUR · {m['nombre']} · salida {m['salida'] or 'sin asignar'} · recibe: {', '.join(sends) or 'nada todavía'}")
    lines += ['', 'En cada insert: elegí la entrada en el selector de entrada del mixer, armá la grabación y nombrá el insert como figura arriba.']
    return '\n'.join(lines) + '\n'


def write_rpp(plan, title):
    tracks = daw_tracks(plan)
    lines = ['<REAPER_PROJECT 0.1 "7.0" 0', f"  TEMPO {plan['tempo']:g} 4 4", f"  SAMPLERATE {plan['frecuencia']} 1 0", '  MASTER_NCH 2 2',
             f'  <NOTES 0 2\n    |{title} · plan de grabación de AudioTaller\n  >']
    for t in tracks:
        rec = f"    REC 0 {t['canal'] - 1} 1 0 0 0 0 0" if t['canal'] else '    REC 0 -1 1 0 0 0 0 0'
        lines += ['  <TRACK', f"    NAME {json.dumps(t['nombre'], ensure_ascii=False)}", f"    PEAKCOL {_reaper_color(t['color'])}", rec, '    NCHAN 2', '  >']
    for m in plan['mezclas']:
        lines += ['  <TRACK', f"    NAME {json.dumps('AUR · ' + m['nombre'], ensure_ascii=False)}", f"    PEAKCOL {_reaper_color('#9B8CFF')}", '    MAINSEND 0 0']
        for index, t in enumerate(tracks):
            if t['key'] and t['key'] in m['envios']:
                lines.append(f'    AUXRECV {index} 3 1 0 0 0 0 0 0 -1:U 0 -1 \'\'')   # envío pre-fader: el músico escucha aunque se baje el fader
        out = _out_index(m['salida'])
        if out is not None:
            lines.append(f'    HWOUT {out} 0 1 0 0 0 0 -1:U -1')
        lines.append('  >')
    lines.append('>')
    return '\n'.join(lines) + '\n'


def write_dawproject(plan, title):
    ids = iter(range(1, 100000))
    nid = lambda: f'id{next(ids)}'
    master = nid()
    structure, groups = [], {}
    for t in daw_tracks(plan):
        groups.setdefault(t.get('sala') or 'DAW', []).append(t)
    for group, items in groups.items():
        group_id, group_channel = nid(), nid()
        children = ''.join(
            f'<Track contentType="audio" loaded="true" id="{nid()}" name={quoteattr(t["nombre"])} color="{t["color"]}">'
            f'<Channel audioChannels="1" destination="{group_channel}" role="regular" solo="false" id="{nid()}">'
            f'<Mute value="false" id="{nid()}" name="Mute"/><Pan max="1.0" min="0.0" unit="normalized" value="0.5" id="{nid()}" name="Pan"/>'
            f'<Volume max="2.0" min="0.0" unit="linear" value="1.0" id="{nid()}" name="Volume"/></Channel></Track>' for t in items)
        structure.append(f'<Track contentType="audio tracks" loaded="true" id="{group_id}" name={quoteattr(group)} color="{items[0]["color"]}">'
                         f'<Channel audioChannels="2" destination="{master}" role="submix" solo="false" id="{group_channel}">'
                         f'<Volume max="2.0" min="0.0" unit="linear" value="1.0" id="{nid()}" name="Volume"/></Channel>{children}</Track>')
    structure.append(f'<Track contentType="audio notes" loaded="true" id="{nid()}" name="Master"><Channel audioChannels="2" role="master" solo="false" id="{master}">'
                     f'<Volume max="2.0" min="0.0" unit="linear" value="1.0" id="{nid()}" name="Volume"/></Channel></Track>')
    project = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project version="1.0"><Application name="AudioTaller" version="0.3"/>'
               f'<Transport><Tempo max="999.0" min="20.0" unit="bpm" value="{plan["tempo"]:g}" id="{nid()}" name="Tempo"/>'
               f'<TimeSignature denominator="4" numerator="4" id="{nid()}"/></Transport><Structure>{"".join(structure)}</Structure>'
               f'<Arrangement id="{nid()}"><Lanes timeUnit="seconds" id="{nid()}"/></Arrangement><Scenes/></Project>')
    metadata = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<MetaData>'
                f'<Title>{escape(title)}</Title><Comment>Plan de grabación de AudioTaller: pistas vacías por sala, listas para grabar a '
                f'{plan["frecuencia"]} Hz / {plan["bits"]} bits. Asigná las entradas y las mezclas de auriculares en el DAW.</Comment></MetaData>')
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as package:
        package.writestr('project.xml', project)
        package.writestr('metadata.xml', metadata)
    return buffer.getvalue()


def safe_name(value):
    return re.sub(r'[<>:"/\\|?*]+', '', value).strip() or 'Plan'


MIC_KIND = 'microfono'
MIC_FILES = ('.pdf', '.png', '.jpg', '.jpeg', '.webp')


def mic_key(model):
    return re.sub(r'[^A-Z0-9]+', '-', clip(model, 60).upper()).strip('-')[:60]


def clean_mic(data):
    model = clip(data.get('modelo'), 60).upper()
    if not model:
        raise ValueError('Escribí el modelo del micrófono.')
    link = clip(data.get('ficha_url'), 400)
    if link and not re.match(r'https?://', link):
        raise ValueError('El enlace de la ficha tiene que empezar con http:// o https://.')
    curves = []
    for item in (data.get('curvas') if isinstance(data.get('curvas'), list) else [])[:8]:
        if isinstance(item, dict):
            points = curve_points(item.get('puntos'))
            if points:
                curves.append(dict(nombre=clip(item.get('nombre'), 40) or f'Curva {len(curves) + 1}', puntos=points))
    single = curve_points(data.get('puntos'))
    if not curves and single:
        curves = [dict(nombre='Respuesta', puntos=single)]
    return dict(modelo=model, tipo=clip(data.get('tipo'), 30), patron=clip(data.get('patron'), 30), phantom=bool(data.get('phantom')),
                ficha_url=link, caracteristicas=clip(data.get('caracteristicas'), 300), notas=clip(data.get('notas'), 600),
                puntos=curves[0]['puntos'] if curves else [], curvas=curves)


def mic_view(mic, key):
    """Micrófono para la interfaz: curvas con nombre (las fichas viejas tenían una sola) y si lo tenés en el estudio."""
    mic = dict(mic, propio=True, key=key)
    if not mic.get('curvas') and mic.get('puntos'):
        mic['curvas'] = [dict(nombre='Respuesta', puntos=mic['puntos'], traza=mic.get('traza'), marco=mic.get('marco'), ejes=mic.get('ejes'))]
    if 'tengo' not in mic:   # antes «guardado en tu biblioteca» se mostraba como «Tuyo»: subir una ficha no significa tenerlo
        mic['tengo'] = not (mic.get('archivo') or mic.get('curva'))
    mic.setdefault('vista', 'ambas')
    return mic


def curve_points(value):
    """Puntos de la curva de respuesta copiados de la ficha: [[Hz, dB], …] o texto «20:-6, 1k:0, 10k:+3»."""
    if isinstance(value, str):
        pairs = []
        for item in re.split(r'[,;\n]+', value):
            found = re.fullmatch(r'\s*([\d.]+)\s*(k?)\s*(?:hz)?\s*[:=]\s*([+-]?[\d.]+)\s*(?:db)?\s*', item, re.I)
            if found:
                pairs.append([float(found.group(1)) * (1000 if found.group(2) else 1), float(found.group(3))])
        value = pairs
    points = []
    for item in value if isinstance(value, list) else []:
        if isinstance(item, (list, tuple)) and len(item) == 2:
            hz, db = num(item[0], -1, 1e9, -1), num(item[1], -60, 30, 0)
            if 10 <= hz <= 40000:   # fuera del rango audible se descarta (no se recorta)
                points.append([round(hz, 1), round(db, 1)])
    return sorted({p[0]: p for p in points}.values())[:80]


def register_recording_plan(app, connect, data_folder=None):
    def song_and_plan(sid):
        with connect() as db:
            song = dict(required_row(db, 'canciones', sid))
            artist = db.execute('SELECT nombre FROM artistas WHERE id=?', (song['artista_id'],)).fetchone()
            plan = doc_get(db, KIND, sid)
        return song, (artist['nombre'] if artist else ''), clean_plan(plan) if plan else None

    def own_mics():
        with connect() as db:
            return {v['modelo']: mic_view(v, k) for k, v in doc_list(db, MIC_KIND).items() if isinstance(v, dict) and v.get('modelo')}

    @app.get('/api/plan-grabacion/catalogo')
    def rp_catalog():
        mics = {k: dict(tipo=v[0], patron=v[1], phantom=v[2]) for k, v in MICS.items()}
        mics.update(own_mics())   # los del productor completan o corrigen los conocidos
        return jsonify(tecnicas=TECHNIQUES, microfonos=mics, equipos=EQUIP_LABELS, escenario=STAGE_KINDS, conexiones=CONN_KINDS,
                       salas=ROOM_KINDS, lienzo=CANVAS)

    @app.get('/api/microfonos')
    def mic_list():
        mine = own_mics()
        builtin = [dict(modelo=k, tipo=v[0], patron=v[1], phantom=v[2], propio=False, tengo=False) for k, v in MICS.items() if k not in mine]
        return jsonify(sorted(list(mine.values()) + builtin, key=lambda m: m['modelo']))

    @app.post('/api/microfonos')
    def mic_save():
        mic = clean_mic(request.get_json() or {})
        key = mic_key(mic['modelo'])
        with connect() as db:
            previous = doc_get(db, MIC_KIND, key) or {}
            mic['archivo'] = previous.get('archivo', '')   # la ficha y la curva subidas se conservan al editar
            mic['curva'] = previous.get('curva', '')
            mic['foto'] = previous.get('foto', '')
            for k in ('traza', 'marco', 'tam', 'ejes', 'curva_auto', 'vista'):
                if k in previous:
                    mic[k] = previous[k]
            # Las curvas leídas de la imagen conservan su lectura (traza y ejes) aunque se les cambie el nombre.
            old_curves = mic_view(previous, key).get('curvas', []) if previous else []
            for i, curve in enumerate(mic['curvas']):
                if i < len(old_curves) and old_curves[i].get('traza') and old_curves[i].get('puntos') == curve['puntos']:
                    curve.update({k: old_curves[i][k] for k in ('traza', 'marco', 'ejes') if old_curves[i].get(k)})
            data = request.get_json() or {}
            mic['tengo'] = bool(data['tengo']) if 'tengo' in data else previous.get('tengo', mic_view(previous, key)['tengo'] if previous else True)
            doc_put(db, MIC_KIND, key, mic)
        return jsonify(mic_view(mic, key))

    @app.post('/api/microfonos/<key>/opciones')
    def mic_options(key):
        """Cambios rápidos desde la ficha: si lo tenés en el estudio y cómo se ve la curva (imagen, curva o ambas)."""
        data = request.get_json() or {}
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
            if not mic:
                raise ValueError('Primero guardá el micrófono.')
            if 'tengo' in data:
                mic['tengo'] = bool(data['tengo'])
            if data.get('vista') in ('ambas', 'imagen', 'curva'):
                mic['vista'] = data['vista']
            doc_put(db, MIC_KIND, key, mic)
        return jsonify(mic_view(mic, key))

    def mic_folder():
        if not data_folder:
            raise ValueError('No hay carpeta de datos para guardar fichas.')
        folder = Path(data_folder()) / 'Microfonos'
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    @app.post('/api/microfonos/<key>/ficha')
    def mic_upload(key):
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
        if not mic:
            raise ValueError('Primero guardá el micrófono.')
        field = {'curva': 'curva', 'foto': 'foto'}.get(request.args.get('tipo'), 'archivo')   # ficha técnica, imagen de la curva o foto
        upload = request.files.get('file')
        suffix = Path(upload.filename or '').suffix.lower() if upload else ''
        if not upload or suffix not in MIC_FILES or (field == 'foto' and suffix == '.pdf'):
            raise ValueError('Subí la foto en PNG, JPG o WEBP.' if field == 'foto' else 'Subí la ficha o la curva en PDF, PNG, JPG o WEBP.')
        # Es una copia nueva dentro de AudioTaller: el archivo elegido por el productor no se toca.
        target = mic_folder() / f"{key}-{uuid.uuid4().hex[:8]}{suffix}"
        upload.save(target)
        if target.stat().st_size > 25 * 1024 * 1024:
            target.unlink()
            raise ValueError('La ficha supera los 25 MB.')
        replaced = [mic.get(field)]
        mic[field] = target.name
        reading = None
        if field == 'foto':
            with connect() as db:
                doc_put(db, MIC_KIND, key, mic)
            if replaced[0] and replaced[0] != target.name:
                (mic_folder() / Path(replaced[0]).name).unlink(missing_ok=True)
            return jsonify(dict(mic_view(mic, key), lectura=None))
        if suffix == '.pdf' and not mic.get('foto'):
            # La foto del micrófono suele venir en la ficha: se toma la imagen más grande que no es un gráfico.
            from mic_curves import photo_from_pdf
            photo = photo_from_pdf(target.read_bytes())
            if photo:
                image = mic_folder() / f"{key}-foto-{uuid.uuid4().hex[:8]}.png"
                image.write_bytes(photo)
                mic['foto'] = image.name
        # La curva se vuelca sola: de la imagen o de las imágenes del PDF del manual. Si no se entiende, queda el archivo subido.
        if field == 'curva' or not mic.get('puntos'):
            from mic_curves import read_curve
            reading, png = read_curve(target.read_bytes(), suffix == '.pdf')
            if reading['ok']:
                mic.update(puntos=reading['puntos'], traza=reading['traza'], marco=reading['marco'], tam=reading['tam'], ejes=reading['ejes'], curva_auto=True,
                           curvas=reading['curvas'], vista=mic.get('vista') or 'ambas')
                if png:   # del PDF se guarda la imagen donde estaba la curva, para verla y comparar
                    image = mic_folder() / f"{key}-{uuid.uuid4().hex[:8]}.png"
                    image.write_bytes(png)
                    replaced.append(mic.get('curva') if field == 'archivo' else None)
                    if field == 'curva' and not mic.get('archivo'):
                        mic['archivo'] = target.name   # el manual en PDF queda como ficha
                    elif field == 'curva':
                        replaced.append(target.name)
                    mic['curva'] = image.name
            elif field == 'curva':
                for k in ('traza', 'marco', 'tam', 'ejes'):
                    mic.pop(k, None)
                mic['curva_auto'] = False
                mic['vista'] = 'imagen'   # sin lectura confiable se conserva la imagen real
                if png:
                    image = mic_folder() / f"{key}-{uuid.uuid4().hex[:8]}.png"
                    image.write_bytes(png)
                    if not mic.get('archivo'):
                        mic['archivo'] = target.name
                    else:
                        replaced.append(target.name)
                    mic['curva'] = image.name
        with connect() as db:
            doc_put(db, MIC_KIND, key, mic)
        for old in replaced:
            if old and old not in (mic.get('archivo'), mic.get('curva')):
                (mic_folder() / Path(old).name).unlink(missing_ok=True)   # la copia anterior era nuestra
        return jsonify(dict(mic_view(mic, key), lectura=dict(ok=reading['ok'], mensaje=reading['mensaje']) if reading else None))

    @app.post('/api/microfonos/<key>/ejes')
    def mic_axes(key):
        """El productor corrige la escala del gráfico: se recalculan los puntos desde la traza guardada."""
        from mic_curves import points_from
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
        if not mic or not mic.get('traza'):
            raise ValueError('Ese micrófono no tiene una curva leída de imagen.')
        data = request.get_json() or {}
        axes = dict(f0=num(data.get('f0'), 1, 100000, 20), f1=num(data.get('f1'), 1, 100000, 20000), top=num(data.get('top'), -100, 100, 10),
                    bottom=num(data.get('bottom'), -100, 100, -20))
        if axes['f0'] >= axes['f1'] or axes['top'] <= axes['bottom']:
            raise ValueError('Revisá los ejes: la frecuencia inicial va antes que la final y el dB de arriba es mayor que el de abajo.')
        curves = mic_view(mic, key).get('curvas', [])
        index = int(num(data.get('curva'), 0, 7, 0))
        if index < len(curves) and curves[index].get('traza'):
            curves[index].update(ejes=axes, puntos=points_from(curves[index]['traza'], axes))
            mic['curvas'] = curves
            if index == 0:
                mic.update(ejes=axes, puntos=curves[0]['puntos'])
        else:
            mic.update(ejes=axes, puntos=points_from(mic['traza'], axes))
        with connect() as db:
            doc_put(db, MIC_KIND, key, mic)
        return jsonify(mic_view(mic, key))

    @app.get('/api/microfonos/<key>/ficha')
    def mic_file(key):
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
        field = {'curva': 'curva', 'foto': 'foto'}.get(request.args.get('tipo'), 'archivo')
        if not mic or not mic.get(field):
            raise ValueError('Ese micrófono no tiene ' + {'curva': 'curva', 'foto': 'foto', 'archivo': 'ficha'}[field] + ' subida.')
        return send_file(mic_folder() / Path(mic[field]).name, conditional=True)

    @app.post('/api/microfonos/<key>/borrar')
    def mic_delete(key):
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
            if mic:
                db.execute('DELETE FROM rediseno_datos WHERE tipo=? AND id=?', (MIC_KIND, key))
        # Los archivos de la ficha quedan en la carpeta de AudioTaller: así «Deshacer» devuelve el micrófono completo.
        return jsonify(ok=True)

    @app.post('/api/microfonos/<key>/desde-web')
    def mic_from_web(key):
        """Trae la curva (y la foto) de la página del fabricante o de la tienda: se leen sus imágenes y queda la que tiene la curva."""
        from mic_web import fetch_page_images
        from mic_curves import read_curve
        with connect() as db:
            mic = doc_get(db, MIC_KIND, key)
        if not mic:
            raise ValueError('Primero guardá el micrófono.')
        url = str((request.get_json() or {}).get('url', '')).strip()
        images, photo = fetch_page_images(url)
        best = None
        for name, data in images:
            reading, _ = read_curve(data)
            if reading['ok'] and (not best or len(reading['curvas']) > len(best[1]['curvas'])):
                best = (name, reading, data)
        if photo and best and photo[1] == best[2]:
            photo = None   # la imagen principal de la página era la curva, no una foto
        if photo and not mic.get('foto'):
            target = mic_folder() / f"{key}-foto-{uuid.uuid4().hex[:8]}{Path(photo[0]).suffix.lower() or '.jpg'}"
            target.write_bytes(photo[1])
            mic['foto'] = target.name
        mic['ficha_url'] = mic.get('ficha_url') or url[:400]
        if best:
            name, reading, data = best
            target = mic_folder() / f"{key}-{uuid.uuid4().hex[:8]}{Path(name).suffix.lower() or '.png'}"
            target.write_bytes(data)
            old = mic.get('curva')
            mic.update(curva=target.name, puntos=reading['puntos'], traza=reading['traza'], marco=reading['marco'], tam=reading['tam'],
                       ejes=reading['ejes'], curva_auto=True, curvas=reading['curvas'], vista='ambas')
            if old and old != target.name:
                (mic_folder() / Path(old).name).unlink(missing_ok=True)
            message = 'Curva traída de la página. ' + reading['mensaje']
        else:
            message = (f'Revisé {len(images)} imágenes de la página y ninguna tenía una curva que se pudiera leer con seguridad. '
                       'Guardá la imagen de la curva desde el navegador y subila, o cargá los puntos a mano.')
        with connect() as db:
            doc_put(db, MIC_KIND, key, mic)
        return jsonify(dict(mic_view(mic, key), lectura=dict(ok=bool(best), mensaje=message + (' Se sumó la foto de la página.' if photo else ''))))

    @app.get('/api/plan-grabacion/<sid>')
    def rp_get(sid):
        song, artist, plan = song_and_plan(sid)
        return jsonify(cancion=dict(id=song['id'], titulo=song['titulo'], artista=artist), plan=plan)

    @app.post('/api/plan-grabacion/<sid>')
    def rp_save(sid):
        plan = clean_plan(request.get_json() or {})
        with connect() as db:
            required_row(db, 'canciones', sid)
            doc_put(db, KIND, sid, plan)
        return jsonify(ok=True, plan=plan)

    def need_plan(sid):
        song, artist, plan = song_and_plan(sid)
        if not plan or not plan['fuentes']:
            raise ValueError('Cargá al menos una fuente con su micrófono en el plan.')
        return song, artist, plan

    @app.get('/api/plan-grabacion/<sid>/excel')
    def rp_excel(sid):
        song, _, plan = need_plan(sid)
        return send_file(io.BytesIO(build_xlsx(plan, song['titulo'])), as_attachment=True, download_name=f"Hoja de ruta - {safe_name(song['titulo'])}.xlsx",
                         mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

    @app.get('/api/plan-grabacion/<sid>/pdf')
    def rp_pdf(sid):
        song, artist, plan = need_plan(sid)
        return send_file(io.BytesIO(build_pdf(plan, song['titulo'], artist)), as_attachment=True, download_name=f"Plan de grabación - {safe_name(song['titulo'])}.pdf",
                         mimetype='application/pdf')

    @app.get('/api/plan-grabacion/<sid>/daw/<kind>')
    def rp_daw_download(sid, kind):
        song, _, plan = need_plan(sid)
        if kind == 'reaper':
            return send_file(io.BytesIO(write_rpp(plan, song['titulo']).encode('utf-8')), as_attachment=True,
                             download_name=f"{safe_name(song['titulo'])} - Grabación.rpp", mimetype='application/octet-stream')
        if kind == 'dawproject':
            return send_file(io.BytesIO(write_dawproject(plan, song['titulo'])), as_attachment=True,
                             download_name=f"{safe_name(song['titulo'])} - Grabación.dawproject", mimetype='application/zip')
        if kind == 'flstudio':
            return send_file(io.BytesIO(fl_track_sheet(plan, song['titulo']).encode('utf-8')), as_attachment=True,
                             download_name=f"{safe_name(song['titulo'])} - Grabación (FL Studio).txt", mimetype='text/plain')
        raise ValueError('Elegí REAPER, DAWproject o FL Studio.')

    @app.post('/api/plan-grabacion/<sid>/crear-sesion')
    def rp_create_session(sid):
        """Crea la sesión vacía en la etapa Grabación de la canción y la registra (no pisa ninguna existente)."""
        kind = (request.get_json() or {}).get('daw')
        if kind not in ('reaper', 'dawproject', 'flstudio'):
            raise ValueError('Elegí REAPER, DAWproject o FL Studio.')
        song, _, plan = need_plan(sid)
        template = None
        if kind == 'flstudio':
            from daw_operations import installed_daws
            with connect() as db:
                fl = [d for d in installed_daws(db) if d['extension'] == '.flp']
            options = [t for d in fl for t in d['plantillas']]
            if not options:
                raise ValueError('No encontré FL Studio ni sus plantillas en esta computadora. Descargá la guía de pistas («o descargarla») y armá la sesión en FL.')
            template = next((t for t in options if 'empty' in t['nombre'].lower() or 'vac' in t['nombre'].lower()), options[0])
        with connect() as db:
            stage = db.execute("SELECT * FROM etapas WHERE clave='grabacion'").fetchone()
        folder = Path(song['carpeta']) / stage['carpeta'] / 'Sesiones AudioTaller'
        folder.mkdir(parents=True, exist_ok=True)
        base, suffix = safe_name(f"{song['titulo']} - Grabación"), {'reaper': '.rpp', 'dawproject': '.dawproject', 'flstudio': '.flp'}[kind]
        number = 1
        while (folder / f'{base}_V{number:03d}{suffix}').exists():
            number += 1
        target = folder / f'{base}_V{number:03d}{suffix}'
        if kind == 'reaper':
            target.write_text(write_rpp(plan, song['titulo']), encoding='utf-8')
        elif kind == 'flstudio':
            import shutil
            shutil.copyfile(template['ruta'], target)   # copia de la plantilla nativa; la original no se toca
            target.with_name(target.stem + ' - pistas.txt').write_text(fl_track_sheet(plan, song['titulo']), encoding='utf-8')
        else:
            target.write_bytes(write_dawproject(plan, song['titulo']))
        identity = uuid.uuid4().hex
        with connect() as db:
            db.execute('INSERT INTO sesiones(id,cancion_id,etapa,daw,ruta,comentario) VALUES(?,?,?,?,?,?)',
                       (identity, sid, 'grabacion', {'reaper': 'Reaper', 'dawproject': 'DAWproject', 'flstudio': 'FL Studio'}[kind], str(target),
                        f"Creada por AudioTaller desde el plan de grabación: {len(plan['fuentes'])} entradas, {len(plan['mezclas'])} mezclas de auriculares."))
            db.execute('INSERT INTO sesion_info VALUES(?,?,?,?)', (identity, target.stem, 0, 'vinculada'))
            db.execute('INSERT INTO eventos(id,cancion_id,etapa,tipo,referencia,detalle) VALUES(?,?,?,?,?,?)',
                       (uuid.uuid4().hex, sid, 'grabacion', 'Sesión creada desde el plan de grabación', identity, target.name))
            db.execute('INSERT INTO estado_cancion(id) VALUES(?) ON CONFLICT(id) DO UPDATE SET actualizado=CURRENT_TIMESTAMP', (sid,))
        return jsonify(ok=True, id=identity, ruta=str(target), nombre=target.name), 201
