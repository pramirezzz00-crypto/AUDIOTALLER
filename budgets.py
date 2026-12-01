"""Presupuestos por canción, disco o cantidad de canciones, con bloques de ítems y PDF con el logo del estudio."""
import io
import re
from units import decimal
import json
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from flask import jsonify, request, send_file
from redesign import doc_get, doc_list, doc_put, short_text
from metadata_export import pdf_text, text_width, wrap
from studio_profile import load_profile

UNITS = ('h', 'UN', 'día', 'sesión', 'canción', 'mes')   # h: símbolo SI de hora (antes «hs»)
STATES = ('Borrador', 'Enviado', 'Aceptado', 'Aceptado parcialmente', 'Ajuste pedido', 'Rechazado', 'Ejecutado')

# Bloques del modelo de presupuesto (A–E del ejemplo) más Postproducción.
TEMPLATE = [
    dict(id='locaciones', titulo='Locaciones', items=[
        dict(concepto='Estudio de grabación (con técnico)', valor=40, cantidad=6, unidad='h'),
        dict(concepto='Estudio de mezcla', valor=60, cantidad=1, unidad='UN')]),
    dict(id='tecnico', titulo='Personal técnico', items=[
        dict(concepto='Ingeniero de grabación', valor=300, cantidad=1, unidad='UN'),
        dict(concepto='Ingeniero de mezcla', valor=300, cantidad=1, unidad='UN')]),
    dict(id='artistico', titulo='Personal artístico', items=[
        dict(concepto='Guitarrista', valor=20, cantidad=3, unidad='h'),
        dict(concepto='Bajista', valor=20, cantidad=3, unidad='h')]),
    dict(id='soporte', titulo='Soporte', items=[
        dict(concepto='Disco rígido', valor=100, cantidad=1, unidad='UN')]),
    dict(id='catering', titulo='Catering', items=[
        dict(concepto='Servicio de catering', valor=25, cantidad=2, unidad='UN')]),
    dict(id='postproduccion', titulo='Postproducción', items=[
        dict(concepto='Mastering', valor=300, cantidad=1, unidad='UN', por_cancion=True)]),
]
# Bloques predefinidos para «Agregar bloques predefinidos». Un presupuesto nuevo empieza vacío: se suman los que hagan falta.
PRESETS = TEMPLATE + [
    dict(id='beat', titulo='Beat / Instrumental', items=[
        dict(concepto='Producción de beat / instrumental', valor=150, cantidad=1, unidad='UN', por_cancion=True)]),
    dict(id='maqueta', titulo='Maqueta', items=[
        dict(concepto='Maqueta / preproducción', valor=100, cantidad=1, unidad='UN', por_cancion=True)]),
    dict(id='edicion', titulo='Edición', items=[
        dict(concepto='Edición y comping', valor=40, cantidad=1, unidad='UN', por_cancion=True),
        dict(concepto='Afinación de voces', valor=30, cantidad=1, unidad='UN', por_cancion=True)]),
    dict(id='mezcla', titulo='Mezcla', items=[
        dict(concepto='Mezcla', valor=250, cantidad=1, unidad='UN', por_cancion=True)]),
    dict(id='mastering', titulo='Mastering', items=[
        dict(concepto='Mastering', valor=120, cantidad=1, unidad='UN', por_cancion=True)]),
    dict(id='diseno_sonoro', titulo='Diseño sonoro', items=[
        dict(concepto='Diseño sonoro', valor=200, cantidad=1, unidad='UN'),
        dict(concepto='Efectos de sonido (Foley)', valor=100, cantidad=1, unidad='UN')]),
]
SUGGESTIONS = {
    'locaciones': ['Estudio de grabación (con técnico)', 'Estudio de mezcla', 'Sala de ensayo', 'Estudio de mastering'],
    'tecnico': ['Ingeniero de grabación', 'Ingeniero de mezcla', 'Asistente de estudio', 'Edición y comping', 'Afinación de voces'],
    'artistico': ['Guitarrista', 'Bajista', 'Baterista', 'Tecladista', 'Violinista', 'Violista', 'Chelista', 'Percusionista', 'Vientos', 'Coros', 'Arreglador'],
    'soporte': ['Disco rígido', 'Material virgen (CD)', 'Alquiler de instrumentos', 'Alquiler de micrófonos'],
    'catering': ['Servicio de catering', 'Traslados', 'Alojamiento'],
    'postproduccion': ['Mastering', 'Mastering para vinilo', 'Stems', 'Versión instrumental', 'Dolby Atmos'],
    'produccion': ['Producción artística', 'Preproducción y maqueta', 'Arreglos', 'Dirección musical'],
    'beat': ['Producción de beat / instrumental', 'Licencia de beat', 'Stems del beat'],
    'maqueta': ['Maqueta / preproducción', 'Guía de voz', 'Programación de batería'],
    'edicion': ['Edición y comping', 'Afinación de voces', 'Limpieza de ruidos', 'Edición de baterías'],
    'mezcla': ['Mezcla', 'Mezcla en Dolby Atmos', 'Revisión adicional de mezcla', 'Stems de mezcla'],
    'mastering': ['Mastering', 'Mastering para vinilo', 'Mastering para streaming', 'DDP'],
    'diseno_sonoro': ['Diseño sonoro', 'Efectos de sonido (Foley)', 'Ambientes', 'Mezcla para video'],
}


def num(value, minimum=0, maximum=10 ** 9):
    try:
        value = float(value)
    except (TypeError, ValueError):
        raise ValueError('Revisá los números del presupuesto.') from None
    if not minimum <= value <= maximum:
        raise ValueError('Un valor del presupuesto está fuera de rango.')
    return round(value, 2)


def clean_budget(data):
    blocks = data.get('bloques', [])
    if not isinstance(blocks, list) or len(blocks) > 30:
        raise ValueError('Demasiados bloques.')
    clean_blocks = []
    for block in blocks:
        items = block.get('items', [])
        if not isinstance(items, list) or len(items) > 80:
            raise ValueError('Demasiados ítems en un bloque.')
        clean_blocks.append(dict(id=short_text(block.get('id') or uuid.uuid4().hex[:8], 40), titulo=short_text(block.get('titulo', ''), 80) or 'Otros',
                                 items=[dict(concepto=short_text(i.get('concepto', ''), 160), valor=num(i.get('valor', 0)), cantidad=num(i.get('cantidad', 1)),
                                             unidad='h' if i.get('unidad') == 'hs' else i.get('unidad') if i.get('unidad') in UNITS else 'UN', por_cancion=bool(i.get('por_cancion')),
                                             nota=short_text(i.get('nota', ''), 200)) for i in items]))
    scope = data.get('alcance') or {}
    kind = scope.get('tipo', 'cantidad')
    if kind not in ('cancion', 'disco', 'cantidad', 'audiovisual'):
        raise ValueError('Elegí si el presupuesto es por canción, por disco, por audiovisual o por cantidad de canciones.')
    currency = lambda v, d: v if v in ('USD', 'ARS') else d
    validity = data.get('validez') or {}
    return dict(titulo=short_text(data.get('titulo', ''), 150) or 'Presupuesto', cliente=short_text(data.get('cliente', ''), 150),
                artista_id=short_text(data.get('artista_id', ''), 40), numero=short_text(data.get('numero', ''), 30),
                alcance=dict(tipo=kind, cancion_id=short_text(scope.get('cancion_id', ''), 40), disco_id=short_text(scope.get('disco_id', ''), 40),
                             audiovisual_id=short_text(scope.get('audiovisual_id', ''), 40), cantidad=int(num(scope.get('cantidad', 1), 1, 200))),
                archivos=[short_text(a, 1000) for a in (data.get('archivos') or [])[:50] if isinstance(a, str)],
                moneda=currency(data.get('moneda'), 'USD'), moneda_pdf=currency(data.get('moneda_pdf'), 'USD'), moneda_pago=currency(data.get('moneda_pago'), 'USD'),
                cotizacion=num(data.get('cotizacion') or 0, 0, 10 ** 8), cotizacion_fuente=short_text(data.get('cotizacion_fuente', ''), 80),
                validez=dict(mostrar=bool(validity.get('mostrar', True)), dias=int(num(validity.get('dias', 15), 1, 365))),
                descuento=num(data.get('descuento', 0), 0, 100), impuesto=num(data.get('impuesto', 0), 0, 100),
                impuesto_nombre=short_text(data.get('impuesto_nombre', 'IVA'), 40), adelanto=num(data.get('adelanto', 0), 0, 100),
                plan=short_text(data.get('plan', ''), 6000), notas=short_text(data.get('notas', ''), 4000),
                estado=data.get('estado') if data.get('estado') in STATES else 'Borrador', bloques=clean_blocks,
                pagos_recibidos=clean_payments(data.get('pagos_recibidos'), ('fecha', 'monto', 'moneda', 'medio', 'nota', 'comprobante')),
                pagos_musicos=clean_payments(data.get('pagos_musicos'), ('nombre', 'concepto', 'monto', 'moneda', 'pagado', 'fecha', 'comprobante')),
                seguimiento=bool(data.get('seguimiento')))


def clean_payments(rows, keys):
    """Seguimiento de pagos (opcional): lo que pagó el artista y lo que se pagó a cada músico, con su comprobante."""
    out = []
    for row in (rows if isinstance(rows, list) else [])[:200]:
        if not isinstance(row, dict):
            continue
        clean = {}
        for k in keys:
            if k == 'monto':
                clean[k] = num(row.get(k, 0) or 0)
            elif k == 'pagado':
                clean[k] = bool(row.get(k))
            elif k == 'moneda':
                clean[k] = row.get(k) if row.get(k) in ('USD', 'ARS') else 'USD'
            elif k == 'fecha':
                value = str(row.get(k, '') or '')
                clean[k] = value if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) else ''
            else:
                clean[k] = short_text(row.get(k, ''), 1000 if k == 'comprobante' else 200)
        out.append(clean)
    return out


def songs_in_scope(db, doc):
    scope = doc['alcance']
    if scope['tipo'] == 'cancion':
        row = db.execute('SELECT c.titulo, a.nombre AS artista FROM canciones c JOIN artistas a ON a.id=c.artista_id WHERE c.id=?', (scope['cancion_id'],)).fetchone()
        return 1, (f"Canción «{row['titulo']}» · {row['artista']}" if row else 'Una canción')
    if scope['tipo'] == 'disco':
        row = db.execute('SELECT d.nombre, a.nombre AS artista FROM discos d JOIN artistas a ON a.id=d.artista_id WHERE d.id=?', (scope['disco_id'],)).fetchone()
        count = db.execute('SELECT COUNT(*) FROM canciones WHERE disco_id=?', (scope['disco_id'],)).fetchone()[0] if row else 0
        count = max(count, 1)
        return count, (f"Disco «{row['nombre']}» · {row['artista']} · {count} canción{'es' if count != 1 else ''}" if row else 'Un disco')
    if scope['tipo'] == 'audiovisual':
        from redesign import doc_get as _doc_get
        av = _doc_get(db, 'audiovisual', scope.get('audiovisual_id', ''), None)
        count = max(len((av or {}).get('canciones', [])), 1)
        return count, (f"Audiovisual «{av.get('nombre', '')}» · {av.get('plantilla', '')}" if av else 'Un audiovisual')
    n = scope['cantidad']
    return n, f"{n} canción{'es' if n != 1 else ''}"


def compute(doc, songs):
    blocks, subtotal = [], 0.0
    for block in doc['bloques']:
        items = []
        for item in block['items']:
            factor = songs if item['por_cancion'] else 1
            total = round(item['valor'] * item['cantidad'] * factor, 2)
            items.append(dict(item, total=total, factor=factor))
        block_total = round(sum(i['total'] for i in items), 2)
        subtotal += block_total
        blocks.append(dict(block, items=items, total=block_total))
    discount = round(subtotal * doc['descuento'] / 100, 2)
    taxed = subtotal - discount
    tax = round(taxed * doc['impuesto'] / 100, 2)
    total = round(taxed + tax, 2)
    return dict(bloques=blocks, subtotal=round(subtotal, 2), descuento=discount, impuesto=tax, total=total, adelanto=round(total * doc['adelanto'] / 100, 2))


def convert(value, source, target, rate):
    if source == target:
        return value
    if not rate:
        raise ValueError('Para convertir entre USD y ARS cargá la cotización (o dejá todo en la misma moneda).')
    return value * rate if (source, target) == ('USD', 'ARS') else value / rate


def money(value, currency):
    # SI: miles separados por un espacio, coma decimal (antes: punto de miles).
    whole = f'{value:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', ' ')
    if whole.endswith(',00'):
        whole = whole[:-3]
    return f'{whole} {currency}'


def next_number(db):
    """Número siguiente del año (2026-001, 2026-002…), sin repetir aunque se hayan borrado presupuestos."""
    year = f'{date.today():%Y}'
    used = [int(m.group(1)) for d in doc_list(db, 'presupuesto').values() for m in [re.fullmatch(year + r'-(\d+)', str(d.get('numero', '')))] if m]
    return f'{year}-{max(used, default=0) + 1:03d}'


def register_budgets(app, connect, logo_path, data_folder=None):
    @app.get('/api/presupuestos')
    def budgets_list():
        with connect() as db:
            docs = doc_list(db, 'presupuesto')
            trashed = {r[0] for r in db.execute("SELECT id FROM entidades_papelera WHERE tipo='presupuesto'")}
            docs = {k: v for k, v in docs.items() if k not in trashed}
            out = []
            for identity, doc in docs.items():
                songs, scope = songs_in_scope(db, doc)
                totals = compute(doc, songs)
                portal = doc.get('portal') or {}
                rev = portal.get('revision', 1)
                answers = [dict(email=a.get('email', ''), decision=a.get('decision', ''), comentario=a.get('comentario', ''))
                           for a in (portal.get('respuestas') or {}).values() if a.get('revision') == rev]
                out.append(dict(id=identity, titulo=doc['titulo'], cliente=doc['cliente'], numero=doc.get('numero', ''), estado=doc['estado'],
                                total=totals['total'], moneda=doc['moneda'], alcance=scope, creado=doc.get('creado', ''), actualizado=doc.get('actualizado', ''),
                                en_portal=bool(portal.get('id')) and not portal.get('retirado'), destinatarios=len(portal.get('miembros') or {}), respuestas=answers))
        out.sort(key=lambda b: b['actualizado'] or b['creado'], reverse=True)
        return jsonify(presupuestos=out)

    @app.get('/api/presupuestos/opciones')
    def budgets_options():
        with connect() as db:
            songs = [dict(r) for r in db.execute('''SELECT c.id,c.titulo,a.nombre AS artista,COALESCE(d.nombre,'') AS disco FROM canciones c
                JOIN artistas a ON a.id=c.artista_id LEFT JOIN discos d ON d.id=c.disco_id ORDER BY a.nombre,c.titulo''')]
            albums = [dict(r) for r in db.execute('''SELECT d.id,d.nombre,a.nombre AS artista,(SELECT COUNT(*) FROM canciones c WHERE c.disco_id=d.id) AS canciones
                FROM discos d JOIN artistas a ON a.id=d.artista_id ORDER BY a.nombre,d.nombre''')]
            artists_det = [dict(r) for r in db.execute('SELECT id,nombre FROM artistas ORDER BY nombre')]
            artists = [a['nombre'] for a in artists_det]
            from redesign import doc_list as _doc_list
            info = _doc_list(db, 'artista')
            for a in artists_det:
                d = info.get(a['id']) or {}
                mails = [(d.get('contacto') or {}).get('email', '') if isinstance(d.get('contacto'), dict) else '']
                mails += [p.get('email', '') for p in d.get('personas', []) if isinstance(p, dict)] + list(d.get('portal_miembros') or [])
                a['correos'] = list(dict.fromkeys(m.strip().lower() for m in mails if isinstance(m, str) and '@' in m))[:20]
            videos = [dict(id=k, nombre=v.get('nombre', ''), plantilla=v.get('plantilla', '')) for k, v in _doc_list(db, 'audiovisual').items()]
        return jsonify(canciones=songs, discos=albums, artistas=artists, artistas_det=artists_det, audiovisuales=videos)

    @app.get('/api/presupuestos/plantilla')
    def budgets_template():
        return jsonify(bloques=TEMPLATE, predefinidos=PRESETS, sugerencias=SUGGESTIONS, unidades=UNITS, estados=STATES)

    @app.post('/api/presupuestos')
    def budget_create():
        data = request.get_json() or {}
        with connect() as db:
            base = dict(titulo=data.get('titulo') or 'Presupuesto', cliente=data.get('cliente', ''), alcance=data.get('alcance') or dict(tipo='cantidad', cantidad=1),
                        bloques=[], numero=next_number(db), moneda='USD', moneda_pdf='USD', moneda_pago='USD',
                        cotizacion=data.get('cotizacion', 0), validez=dict(mostrar=True, dias=15), adelanto=50,
                        notas='Los valores no incluyen gastos de traslado fuera de la ciudad salvo que se indique.')
            doc = clean_budget(base)
            doc['creado'] = doc['actualizado'] = datetime.now().isoformat(timespec='seconds')
            identity = uuid.uuid4().hex[:12]
            doc_put(db, 'presupuesto', identity, doc)
        return jsonify(id=identity), 201

    @app.get('/api/presupuestos/<bid>')
    def budget_get(bid):
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            songs, scope = songs_in_scope(db, doc)
            return jsonify(presupuesto=doc, calculo=compute(doc, songs), canciones=songs, alcance_texto=scope)

    @app.post('/api/presupuestos/<bid>')
    def budget_save(bid):
        with connect() as db:
            old = doc_get(db, 'presupuesto', bid, None)
            if not old:
                raise ValueError('No encuentro ese presupuesto.')
            doc = clean_budget(request.get_json() or {})
            if old.get('portal'):
                doc['portal'] = old['portal']   # lo maneja el envío por el portal, no el editor
            doc['creado'] = old.get('creado', '')
            doc['actualizado'] = datetime.now().isoformat(timespec='seconds')
            doc_put(db, 'presupuesto', bid, doc)
            songs, scope = songs_in_scope(db, doc)
            return jsonify(presupuesto=doc, calculo=compute(doc, songs), canciones=songs, alcance_texto=scope)

    @app.post('/api/presupuestos/<bid>/duplicar')
    def budget_duplicate(bid):
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            doc = dict(doc, titulo=doc['titulo'] + ' (copia)', estado='Borrador', numero=next_number(db), portal={}, pagos_recibidos=[],
                       creado=datetime.now().isoformat(timespec='seconds'), actualizado=datetime.now().isoformat(timespec='seconds'))
            identity = uuid.uuid4().hex[:12]
            doc_put(db, 'presupuesto', identity, doc)
        return jsonify(id=identity), 201

    @app.post('/api/presupuestos/<bid>/borrar')
    def budget_delete(bid):
        """Va a la Papelera (se restaura desde ahí o con Ctrl+Z). Si está en el portal esperando respuesta, primero se retira."""
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            portal = doc.get('portal') or {}
            if portal.get('id') and not portal.get('retirado'):
                raise ValueError('Este presupuesto está en el portal del artista. Retiralo del portal antes de borrarlo, así no queda un enlace sin respaldo.')
            group = f'presupuesto:{bid}'
            db.execute('INSERT OR IGNORE INTO entidades_papelera(tipo,id,grupo) VALUES(?,?,?)', ('presupuesto', bid, group))
        return jsonify(ok=True, grupo=group)

    @app.get('/api/presupuestos/<bid>/pagos.pdf')
    def budget_payments_pdf(bid):
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            songs, _ = songs_in_scope(db, doc)
            profile = load_profile(db)
        pdf = payments_pdf_bytes(doc, compute(doc, songs), profile)
        name = ''.join(ch for ch in f"Pagos {doc.get('numero', '')} {doc['titulo']}" if ch.isalnum() or ch in ' -_').strip().replace(' ', '_')
        return send_file(io.BytesIO(pdf), mimetype='application/pdf', as_attachment=True, download_name=(name or 'Pagos') + '.pdf')

    @app.get('/api/presupuestos/<bid>.pdf')
    def budget_pdf(bid):
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            songs, scope = songs_in_scope(db, doc)
            profile = load_profile(db)
        logo = logo_path().read_bytes() if logo_path().exists() else None
        pdf = budget_pdf_bytes(doc, compute(doc, songs), scope, songs, profile, logo)
        name = ''.join(ch for ch in f"Presupuesto {doc.get('numero', '')} {doc['titulo']}" if ch.isalnum() or ch in ' -_').strip().replace(' ', '_')
        return send_file(io.BytesIO(pdf), mimetype='application/pdf', as_attachment=True, download_name=(name or 'Presupuesto') + '.pdf')

    def budgets_root():
        return Path(data_folder()) / 'Presupuestos' if data_folder else Path(logo_path()).parent / 'Presupuestos'

    def budget_folder(db, doc):
        """Carpeta donde se guarda el PDF: la de la canción, el disco o el artista asociado (subcarpeta Presupuestos); si no, la general."""
        scope = doc['alcance']
        row = None
        if scope['tipo'] == 'cancion' and scope.get('cancion_id'):
            row = db.execute('SELECT carpeta FROM canciones WHERE id=?', (scope['cancion_id'],)).fetchone()
        elif scope['tipo'] == 'disco' and scope.get('disco_id'):
            row = db.execute('SELECT carpeta FROM discos WHERE id=?', (scope['disco_id'],)).fetchone()
        if not (row and row['carpeta']) and doc.get('artista_id'):
            row = db.execute('SELECT carpeta FROM artistas WHERE id=?', (doc['artista_id'],)).fetchone()
        base = Path(row['carpeta']) if row and row['carpeta'] else None
        return (base / 'Presupuestos') if base else budgets_root()

    @app.post('/api/presupuestos/<bid>/guardar-pdf')
    def budget_save_pdf(bid):
        """Guarda una copia del PDF en la biblioteca (nunca pisa: si existe, numera) y la registra en el presupuesto."""
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            songs, scope = songs_in_scope(db, doc)
            profile = load_profile(db)
            folder = budget_folder(db, doc)
        logo = logo_path().read_bytes() if logo_path().exists() else None
        pdf = budget_pdf_bytes(doc, compute(doc, songs), scope, songs, profile, logo)
        folder.mkdir(parents=True, exist_ok=True)
        stem = ''.join(ch for ch in f"Presupuesto {doc.get('numero', '')} {doc['titulo']}" if ch.isalnum() or ch in ' -_').strip() or 'Presupuesto'
        target, n = folder / f'{stem}.pdf', 2
        while target.exists():
            target, n = folder / f'{stem} ({n}).pdf', n + 1
        target.write_bytes(pdf)
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, {})
            doc['archivos'] = ([str(target)] + [a for a in doc.get('archivos', []) if a != str(target)])[:50]
            doc_put(db, 'presupuesto', bid, doc)
        return jsonify(ok=True, ruta=str(target), carpeta=str(folder))

    @app.post('/api/presupuestos/carpeta')
    def budgets_open_folder():
        """Abre la carpeta de presupuestos (la general, o la del presupuesto indicado)."""
        from runtime_paths import open_path
        data = request.get_json() or {}
        folder = budgets_root()
        if data.get('id'):
            with connect() as db:
                doc = doc_get(db, 'presupuesto', data['id'], None)
                if doc:
                    folder = budget_folder(db, doc)
        folder.mkdir(parents=True, exist_ok=True)
        open_path(str(folder))
        return jsonify(ok=True, carpeta=str(folder))


# ── PDF ──
def jpeg_size(data):
    i = 2
    while i < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        length = int.from_bytes(data[i + 2:i + 4], 'big')
        if marker in (0xC0, 0xC1, 0xC2):
            return int.from_bytes(data[i + 7:i + 9], 'big'), int.from_bytes(data[i + 5:i + 7], 'big'), data[i + 9]
        i += 2 + length
    raise ValueError('No pude leer el logo.')


def budget_pdf_bytes(doc, calc, scope, songs, profile, logo):
    W, H, M = 595, 842, 48
    pages, ops = [], []
    y = H - M
    out_cur, rate, base_cur = doc['moneda_pdf'], doc['cotizacion'], doc['moneda']
    if not rate:
        out_cur = base_cur   # sin cotización el PDF va en la moneda en que se cargaron los valores
    conv = lambda v: convert(v, base_cur, out_cur, rate)
    accent = (0.06, 0.43, 0.39)
    studio = profile.get('estudio') or ' '.join(filter(None, (profile.get('nombre'), profile.get('apellido')))) or 'Tu estudio'
    contact = [x for x in (profile.get('direccion'), profile.get('ciudad'), profile.get('celular'), profile.get('email'), profile.get('web'), profile.get('instagram')) if x]

    def text(x, yy, value, size=10, bold=False, color=(0.1, 0.1, 0.12), right=False):
        if right:
            x -= text_width(value, size, bold)
        ops.append(f'BT /{"F2" if bold else "F1"} {size} Tf {color[0]} {color[1]} {color[2]} rg {x:.1f} {yy:.1f} Td ({pdf_text(value).decode("latin-1")}) Tj ET')

    def footer():
        ops.append(f'0.85 0.85 0.85 RG 0.5 w {M} 40 m {W - M} 40 l S')
        text(M, 28, f'{studio} · Presupuesto {doc.get("numero", "")}', 8, False, (0.45, 0.45, 0.45))
        text(W - M, 28, f'página {len(pages) + 1}', 8, False, (0.45, 0.45, 0.45), right=True)

    def new_page():
        nonlocal ops, y
        if ops:
            pages.append(ops)
        ops, y = [], H - M
        footer()

    def need(h):
        if y - h < 60:
            new_page()

    new_page()
    # encabezado: logo + datos del estudio
    if logo:
        w, h, _ = jpeg_size(logo)
        scale = min(150 / w, 64 / h)
        ops.append(f'q {w * scale:.1f} 0 0 {h * scale:.1f} {M} {H - M - h * scale:.1f} cm /Logo Do Q')
    else:
        text(M, H - M - 22, studio, 20, True, accent)
    yy = H - M - 8
    text(W - M, yy, studio, 12, True, right=True); yy -= 14
    if profile.get('tipo') == 'estudio' and profile.get('productores'):
        text(W - M, yy, 'Producción: ' + ', '.join(' '.join(filter(None, (p['nombre'], p['apellido']))) for p in profile['productores'][:4]), 8.5, False, (0.4, 0.4, 0.4), right=True); yy -= 12
    for line in contact[:4]:
        text(W - M, yy, line, 8.5, False, (0.4, 0.4, 0.4), right=True); yy -= 12
    y = min(yy, H - M - 70) - 18
    ops.append(f'{accent[0]} {accent[1]} {accent[2]} RG 2 w {M} {y} m {W - M} {y} l S'); y -= 30
    text(M, y, 'PRESUPUESTO', 22, True); text(W - M, y + 6, f'N.° {doc.get("numero", "")}', 10, True, right=True)
    text(W - M, y - 8, 'Fecha: ' + date.today().strftime('%d/%m/%Y'), 9, False, (0.4, 0.4, 0.4), right=True); y -= 26
    rows = [('Proyecto', doc['titulo']), ('Artista / cliente', doc['cliente'] or '—'), ('Alcance', scope)]
    if doc['validez']['mostrar']:
        rows.append(('Validez', f"{doc['validez']['dias']} días · hasta el {(date.today() + timedelta(days=doc['validez']['dias'])).strftime('%d/%m/%Y')}"))
    for key, value in rows:
        text(M, y, key, 9.5, False, (0.45, 0.45, 0.45))
        for line in wrap(value, 9.5, W - 2 * M - 120):
            text(M + 120, y, line, 9.5, True); y -= 13
        y -= 2
    y -= 8
    cols = [M, M + 250, M + 335, M + 410, W - M]

    def table_head(labels):
        nonlocal y
        ops.append(f'0.94 0.96 0.95 rg {M} {y - 6} {W - 2 * M} 18 re f')
        text(cols[0] + 6, y, labels[0], 8.5, True)
        for i, label in enumerate(labels[1:], 1):
            text(cols[i + 1] - 6, y, label, 8.5, True, right=True)
        y -= 20

    letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    for index, block in enumerate(calc['bloques']):
        if not block['items']:
            continue
        need(70)
        text(M, y, f"{letters[index % 26]}. {block['titulo'].upper()}", 11, True, accent); y -= 18
        table_head(['Concepto', 'Valor', 'Cantidad', 'Total'])
        for item in block['items']:
            lines = wrap(item['concepto'] + (f" (×{item['factor']} canciones)" if item['factor'] > 1 else ''), 9, cols[1] - cols[0] - 14)
            need(14 * len(lines) + 4)
            top = y
            for line in lines:
                text(cols[0] + 6, y, line, 9); y -= 12
            text(cols[2] - 6, top, money(conv(item['valor']), out_cur), 9, right=True)
            qty = f"{decimal(item['cantidad'], 2)} {'h' if item['unidad'] == 'hs' else item['unidad']}"
            text(cols[3] - 6, top, qty, 9, right=True)
            text(cols[4] - 6, top, money(conv(item['total']), out_cur), 9, True, right=True)
            y -= 2
            ops.append(f'0.88 0.88 0.88 RG 0.5 w {M} {y + 4} m {W - M} {y + 4} l S'); y -= 6
        text(cols[4] - 6, y, 'Subtotal ' + money(conv(block['total']), out_cur), 9, True, (0.3, 0.3, 0.3), right=True); y -= 22
    # totales
    need(160)
    text(M, y, f"{letters[len(calc['bloques']) % 26]}. TOTALES", 11, True, accent); y -= 18
    table_head(['Concepto', '', '', 'Total'])
    for index, block in enumerate(calc['bloques']):
        if block['items']:
            text(cols[0] + 6, y, f"{index + 1}. {block['titulo']}", 9.5)
            text(cols[4] - 6, y, money(conv(block['total']), out_cur), 9.5, right=True); y -= 15
    ops.append(f'0.7 0.7 0.7 RG 0.6 w {M} {y + 6} m {W - M} {y + 6} l S'); y -= 6
    def total_line(label, value, bold=False, size=10):
        nonlocal y
        text(cols[2] - 6, y, label, size, bold, right=False)
        text(cols[4] - 6, y, value, size, bold, right=True); y -= size + 6
    total_line('Subtotal', money(conv(calc['subtotal']), out_cur))
    if calc['descuento']:
        total_line(f"Descuento {decimal(doc['descuento'], 2)} %", '- ' + money(conv(calc['descuento']), out_cur))
    if calc['impuesto']:
        total_line(f"{doc['impuesto_nombre']} {decimal(doc['impuesto'], 2)} %", money(conv(calc['impuesto']), out_cur))
    y -= 8
    ops.append(f'{accent[0]} {accent[1]} {accent[2]} rg {cols[2] - 12} {y - 8} {W - M - cols[2] + 12} 26 re f')
    text(cols[2] - 4, y, 'TOTAL', 13, True, (1, 1, 1))
    text(cols[4] - 6, y, money(conv(calc['total']), out_cur), 13, True, (1, 1, 1), right=True); y -= 30
    # La cotización cambia: el PDF no muestra un tipo de cambio ni un equivalente; solo aclara cómo se convierte al pagar.
    if out_cur != doc['moneda_pago'] or base_cur != out_cur:
        text(W - M, y, 'Conversión: cotización BNA al día de la fecha del pago.', 8.5, False, (0.4, 0.4, 0.4), right=True)
    y -= 22
    conditions = [f"Forma de pago: en {'dólares estadounidenses (USD)' if doc['moneda_pago'] == 'USD' else 'pesos argentinos (ARS)'}"
                  + (f", según la cotización BNA al día de la fecha del pago." if doc['moneda_pago'] != out_cur else '.')]
    if doc['adelanto']:
        conditions.append(f"Adelanto del {decimal(doc['adelanto'], 2)} % para reservar fechas: {money(conv(calc['adelanto']), out_cur)}.")
    if doc['validez']['mostrar']:
        conditions.append(f"Presupuesto válido por {doc['validez']['dias']} días desde su emisión.")
    need(30 + 14 * len(conditions))
    text(M, y, 'CONDICIONES', 10, True, accent); y -= 16
    for line in conditions:
        for part in wrap('• ' + line, 9.5, W - 2 * M):
            need(14); text(M, y, part, 9.5); y -= 13
    y -= 8
    for title, body in (('PLAN DE TRABAJO', doc['plan']), ('NOTAS', doc['notas'])):
        if body.strip():
            need(40)
            text(M, y, title, 10, True, accent); y -= 16
            for paragraph in body.split('\n'):
                for part in wrap(paragraph or ' ', 9.5, W - 2 * M):
                    need(14); text(M, y, part, 9.5); y -= 13
            y -= 8
    need(30)
    text(M, y - 8, 'Presupuesto generado con AudioTaller', 7.5, False, (0.55, 0.55, 0.55))
    pages.append(ops)
    return pdf_file(pages, W, H, logo)


def pdf_file(pages, W, H, logo=None):
    """Arma el PDF (Helvetica + logo JPEG opcional) a partir de las páginas de operaciones."""
    objects = ['<< /Type /Catalog /Pages 2 0 R >>', None,
               '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
               '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']
    xobject = ''
    if logo:
        w, h, comps = jpeg_size(logo)
        space = '/DeviceGray' if comps == 1 else '/DeviceCMYK' if comps == 4 else '/DeviceRGB'
        objects.append(f'<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace {space} /BitsPerComponent 8 /Filter /DCTDecode /Length {len(logo)} >>\nstream\n'.encode() + logo + b'\nendstream')
        xobject = f' /XObject << /Logo {len(objects)} 0 R >>'
    kids = []
    for page in pages:
        stream = '\n'.join(page).encode('latin-1')
        objects.append(b'<< /Length %d >>\nstream\n' % len(stream) + stream + b'\nendstream')
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>{xobject} >> /Contents {len(objects)} 0 R >>')
        kids.append(len(objects))
    objects[1] = f'<< /Type /Pages /Kids [{" ".join(f"{k} 0 R" for k in kids)}] /Count {len(kids)} >>'
    out = io.BytesIO()
    out.write(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets = []
    for number, obj in enumerate(objects, 1):
        offsets.append(out.tell())
        out.write(f'{number} 0 obj\n'.encode())
        out.write(obj if isinstance(obj, bytes) else obj.encode('latin-1'))
        out.write(b'\nendobj\n')
    xref = out.tell()
    out.write(f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode())
    for offset in offsets:
        out.write(f'{offset:010d} 00000 n \n'.encode())
    out.write(f'trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())
    return out.getvalue()


def payments_pdf_bytes(doc, calc, profile):
    """Informe de pagos: lo cobrado al artista, el saldo y lo pagado (o pendiente) a músicos y técnicos."""
    W, H, M = 595, 842, 48
    pages, ops = [], []
    y = H - M
    base, rate = doc['moneda'], doc['cotizacion']
    studio = profile.get('estudio') or ' '.join(filter(None, (profile.get('nombre'), profile.get('apellido')))) or 'Tu estudio'
    accent = (0.06, 0.43, 0.39)

    def text(x, yy, value, size=10, bold=False, color=(0.1, 0.1, 0.12), right=False):
        value = str(value)
        if right:
            x -= text_width(value, size, bold)
        ops.append(f'BT /{"F2" if bold else "F1"} {size} Tf {color[0]} {color[1]} {color[2]} rg {x:.1f} {yy:.1f} Td ({pdf_text(value).decode("latin-1")}) Tj ET')

    def new_page():
        nonlocal ops, y
        if ops:
            pages.append(ops)
        ops, y = [], H - M
        ops.append(f'0.85 0.85 0.85 RG 0.5 w {M} 40 m {W - M} 40 l S')
        text(M, 28, f'{studio} · Pagos del presupuesto {doc.get("numero", "")}', 8, False, (0.45, 0.45, 0.45))
        text(W - M, 28, f'página {len(pages) + 1}', 8, False, (0.45, 0.45, 0.45), right=True)

    def need(h):
        if y - h < 60:
            new_page()

    def in_base(row):
        return convert(num(row.get('monto', 0)), row.get('moneda', base), base, rate)

    new_page()
    text(M, y - 18, 'Informe de pagos', 20, True, accent)
    text(M, y - 38, f'{doc["titulo"]} · Presupuesto N.° {doc.get("numero", "")}' + (f' · {doc["cliente"]}' if doc.get('cliente') else ''), 10)
    y -= 66
    received, musicians = doc.get('pagos_recibidos', []), doc.get('pagos_musicos', [])
    paid = sum(in_base(r) for r in received)
    rows = [('Total del presupuesto', money(calc['total'], base)), ('Cobrado', money(paid, base)), ('Saldo del artista', money(max(0, calc['total'] - paid), base)),
            ('Pagado a músicos y técnicos', money(sum(in_base(r) for r in musicians if r.get('pagado')), base)),
            ('Falta pagar a músicos y técnicos', money(sum(in_base(r) for r in musicians if not r.get('pagado')), base))]
    for label, value in rows:
        text(M, y, label, 10.5, label.startswith('Saldo')); text(W - M, y, value, 10.5, label.startswith('Saldo'), right=True); y -= 16
    for title, items, columns in (('Pagos recibidos', received, lambda r: (r.get('fecha', ''), r.get('medio', '') or '—', 'Comprobante' if r.get('comprobante') else '', money(num(r.get('monto', 0)), r.get('moneda', base)))),
                                  ('Pagos a músicos y técnicos', musicians, lambda r: (r.get('nombre', '') or '—', r.get('concepto', ''), 'Pagado' if r.get('pagado') else 'Pendiente', money(num(r.get('monto', 0)), r.get('moneda', base))))):
        y -= 14; need(40)
        text(M, y, title, 13, True, accent); y -= 8
        ops.append(f'{accent[0]} {accent[1]} {accent[2]} RG 1 w {M} {y:.1f} m {W - M} {y:.1f} l S'); y -= 16
        if not items:
            text(M, y, 'Sin registros.', 9.5, False, (0.45, 0.45, 0.45)); y -= 14
        for r in items:
            need(16)
            a, b, c, d = columns(r)
            text(M, y, str(a)[:34], 9.5); text(M + 150, y, str(b)[:40], 9.5); text(M + 360, y, c, 9.5, False, (0.4, 0.4, 0.4)); text(W - M, y, d, 9.5, True, right=True)
            y -= 14
    if base != doc['moneda_pago'] or any(r.get('moneda') != base for r in received + musicians):
        y -= 10; need(20)
        text(M, y, f'Montos convertidos a {base}: cotización BNA al día de la fecha del pago.', 8.5, False, (0.4, 0.4, 0.4))
    need(30)
    text(M, y - 18, 'Informe generado con AudioTaller', 7.5, False, (0.55, 0.55, 0.55))
    pages.append(ops)
    return pdf_file(pages, W, H)
