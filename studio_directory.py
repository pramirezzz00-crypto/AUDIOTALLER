"""Directorio de estudios del productor y compatibilidad con el plan de grabación de una canción.

Los estudios son fichas locales (rediseno_datos · tipo `estudio`): las carga el productor, las importa de un
archivo `.studio.json` o las comparte. No se hace scraping ni se guardan datos de servicios externos: la búsqueda
afuera abre Google Maps o los directorios en el navegador.

La compatibilidad es determinística y explicable: cada requerimiento del plan queda como «tiene», «reemplazo
posible», «falta», «lo llevás vos» o «sin dato». Un dato que no figura en una ficha incompleta es «sin dato», nunca «falta».
"""
import json
from units import khz
import re
import uuid
from datetime import date

from flask import jsonify, request, send_file
import io

from recording_plan import KIND as PLAN_KIND, MICS, clean_plan, clip, num
from redesign import doc_get, doc_list, doc_put

KIND = 'estudio'
TYPES = ('Estudio de grabación', 'Estudio de mezcla y mastering', 'Home studio', 'Sala de ensayo', 'Estudio audiovisual', 'Doblaje y locución', 'Podcast')
SOURCES = ('Cargado por mí', 'Web del estudio', 'Confirmado por el estudio')
FORMAT = 'audiotaller-estudio-v1'
EXTERNAL = [
    dict(nombre='Invisible', url='https://www.invisible.com.ar/', desc='Directorio del audio argentino: estudios, técnicos y servicios.'),
    dict(nombre='SalaEnsayo', url='https://salaensayo.com/argentina/', desc='Salas de ensayo y estudios de grabación en Argentina.'),
    dict(nombre='MedioAgudo', url='https://www.medioagudo.com/', desc='Músicos, servicios, salas y estudios de la escena.'),
    dict(nombre='MOZIC', url='https://www.mozic.app/', desc='Salas de ensayo y reservas.'),
    dict(nombre='SoundBetter', url='https://soundbetter.com/s/recording-studios/buenos-aires-argentina', desc='Estudios y profesionales (internacional, en inglés).'),
]


def clean_studio(data):
    if not isinstance(data, dict):
        raise ValueError('Ficha de estudio inválida.')
    rooms = [dict(nombre=clip(r.get('nombre'), 60), tipo=clip(r.get('tipo'), 30), m2=num(r.get('m2'), 0, 5000, 0), aislacion=bool(r.get('aislacion')))
             for r in (data.get('salas') if isinstance(data.get('salas'), list) else [])[:20] if isinstance(r, dict) and clip(r.get('nombre'), 60)]
    mics = []
    for m in (data.get('microfonos') if isinstance(data.get('microfonos'), list) else [])[:150]:
        if isinstance(m, dict) and clip(m.get('modelo'), 60):
            mics.append(dict(modelo=clip(m.get('modelo'), 60).upper(), cantidad=int(num(m.get('cantidad'), 0, 99, 1))))
    contact = data.get('contacto') if isinstance(data.get('contacto'), dict) else {}
    # Un dato vacío queda como None («sin dato»), nunca como 0: cero significaría «no tiene».
    number = lambda key, top: None if data.get(key) is None or str(data.get(key)).strip() == '' else int(num(data.get(key), 0, top, 0))
    return dict(nombre=clip(data.get('nombre'), 120) or 'Estudio', tipo=clip(data.get('tipo'), 40) if clip(data.get('tipo'), 40) in TYPES else TYPES[0],
                provincia=clip(data.get('provincia'), 100), localidad=clip(data.get('localidad'), 100), direccion=clip(data.get('direccion'), 200),
                web=clip(data.get('web'), 300), contacto={k: clip(contact.get(k), 120) for k in ('telefono', 'whatsapp', 'email', 'instagram')},
                tarifa=clip(data.get('tarifa'), 120), notas=clip(data.get('notas'), 3000), favorito=bool(data.get('favorito')),
                fuente=clip(data.get('fuente'), 40) if clip(data.get('fuente'), 40) in SOURCES else SOURCES[0], actualizado=clip(data.get('actualizado'), 20) or date.today().isoformat(),
                salas=rooms, cabinas=number('cabinas', 50), entradas=number('entradas', 512), mezclas_auriculares=number('mezclas_auriculares', 64),
                frecuencia_max=number('frecuencia_max', 384000), microfonos=mics, inventario_completo=bool(data.get('inventario_completo')),
                instrumentos=[clip(i, 60) for i in (data.get('instrumentos') if isinstance(data.get('instrumentos'), list) else [])[:80] if clip(i, 60)],
                consola=clip(data.get('consola'), 120), daw=clip(data.get('daw'), 120), monitoreo=clip(data.get('monitoreo'), 200))


def plan_requirements(plan):
    """Lo que el plan necesita del estudio. En overdubs se graba por partes: los micrófonos y entradas
    se reutilizan entre tomas, así que cuenta el máximo de una misma fuente; en simultánea, todo junto."""
    sources = plan['fuentes']
    groups = {}
    for s in sources:
        groups.setdefault(s['fuente'].lower() or s['id'], []).append(s)
    simultaneous = plan['modo'] == 'simultanea'
    inputs = len(sources) if simultaneous else max((len(g) for g in groups.values()), default=0)
    mics = {}
    for group in ([sources] if simultaneous else groups.values()):
        count = {}
        for s in group:
            if s['tecnica'] == 'di' or not s['mic']:
                continue
            key = (s['mic'].upper(), s['aporta'] == 'Productor')
            count[key] = count.get(key, 0) + 1
        for key, n in count.items():
            mics[key] = max(mics.get(key, 0), n)
    rooms_with_sources = {s['sala'] for s in sources if s['sala']}
    booths = sum(1 for r in plan['salas'] if r['tipo'] == 'Aislación' and r['id'] in rooms_with_sources)
    instruments = sorted({e['tipo'] for e in plan['equipos'] if e['tipo'] in ('piano', 'bateria', 'amplificador')})
    return dict(entradas=inputs, microfonos=mics, cabinas=booths if simultaneous else 0, mezclas=len(plan['mezclas']),
                instrumentos=instruments, frecuencia=plan['frecuencia'], simultanea=simultaneous)


INSTRUMENT_WORDS = dict(piano=('piano',), bateria=('batería', 'bateria', 'drums'), amplificador=('amplificador', 'ampli', 'amp ', 'marshall', 'fender', 'vox ac'))
INSTRUMENT_NAMES = dict(piano='Piano', bateria='Batería', amplificador='Amplificador')


def evaluate(studio, plan):
    req = plan_requirements(plan)
    rows = []

    def add(group, label, state, detail=''):
        rows.append(dict(grupo=group, requisito=label, estado=state, detalle=detail))

    def numeric(group, label, need, have, unit):
        if not need:
            return
        if have is None:
            add(group, label, 'desconocido', f'Necesitás {need} {unit}; la ficha no lo indica.')
        elif have >= need:
            add(group, label, 'tiene', f'Necesitás {need}, tiene {have}.')
        else:
            add(group, label, 'falta', f'Necesitás {need}, tiene {have}.')
    numeric('Canales', 'Entradas simultáneas' + ('' if req['simultanea'] else ' (por overdub)'), req['entradas'], studio['entradas'], 'entradas')
    numeric('Salas', 'Cabinas de aislación', req['cabinas'], studio['cabinas'], 'cabinas')
    numeric('Monitoreo', 'Mezclas de auriculares', req['mezclas'], studio['mezclas_auriculares'], 'mezclas')
    if studio['frecuencia_max'] is not None and studio['frecuencia_max'] < req['frecuencia']:
        add('Canales', f"Grabar a {khz(req['frecuencia'])}", 'falta', f"Graba hasta {khz(studio['frecuencia_max'])}.")
    stock = {}
    for m in studio['microfonos']:
        stock[m['modelo']] = stock.get(m['modelo'], 0) + m['cantidad']
    for (model, mine), need in sorted(req['microfonos'].items()):
        label = f'{need} × {model}'
        if mine:
            add('Micrófonos', label, 'aporta', 'Lo llevás vos.')
            continue
        have = stock.get(model, 0)
        if have >= need:
            add('Micrófonos', label, 'tiene', f'Tiene {have}.')
            continue
        info = MICS.get(model)
        similar = [m for m in stock if m != model and info and MICS.get(m) and MICS[m][0] == info[0] and MICS[m][1] == info[1] and stock[m] >= need]
        if similar:
            add('Micrófonos', label, 'reemplazo', f"{'Tiene ' + str(have) + '. ' if have else ''}Posible reemplazo: {', '.join(similar[:3])} "
                f"(mismo tipo y patrón; no suena igual: confirmalo).")
        elif have:
            add('Micrófonos', label, 'falta', f'Tiene {have} de {need}.')
        elif studio['inventario_completo']:
            add('Micrófonos', label, 'falta', 'No figura en su inventario (marcado como completo).')
        else:
            add('Micrófonos', label, 'desconocido', 'No figura en la ficha: preguntá.')
    text = ' '.join(studio['instrumentos']).lower() + ' '
    for kind in req['instrumentos']:
        if any(w in text for w in INSTRUMENT_WORDS[kind]):
            add('Instrumentos', INSTRUMENT_NAMES[kind], 'tiene')
        elif studio['instrumentos'] and studio['inventario_completo']:
            add('Instrumentos', INSTRUMENT_NAMES[kind], 'falta', 'No figura en su lista de instrumentos.')
        else:
            add('Instrumentos', INSTRUMENT_NAMES[kind], 'desconocido', 'No figura en la ficha: preguntá.')
    states = {r['estado'] for r in rows}
    missing = [r for r in rows if r['estado'] == 'falta']
    if missing and all(r['grupo'] == 'Micrófonos' for r in missing):
        verdict = 'Compatible si llevás equipo'
    elif missing:
        verdict = 'Incompatible'
    elif 'desconocido' in states:
        verdict = 'Falta confirmar'
    elif 'reemplazo' in states:
        verdict = 'Compatible con reemplazos'
    else:
        verdict = 'Compatible'
    known = sum(1 for r in rows if r['estado'] != 'desconocido')
    return dict(veredicto=verdict, filas=rows, cobertura=round(100 * known / len(rows)) if rows else 0)


RANK = {'Compatible': 0, 'Compatible con reemplazos': 1, 'Compatible si llevás equipo': 2, 'Falta confirmar': 3, 'Incompatible': 4}


def register_studio_directory(app, connect):
    @app.get('/api/estudios')
    def sd_list():
        with connect() as db:
            studios = [dict(v, id=k) for k, v in doc_list(db, KIND).items()]
        return jsonify(estudios=sorted(studios, key=lambda s: (not s.get('favorito'), s.get('nombre', '').lower())), externos=EXTERNAL, tipos=TYPES, fuentes=SOURCES)

    @app.post('/api/estudios')
    @app.post('/api/estudios/<sid>')
    def sd_save(sid=None):
        studio = clean_studio(request.get_json() or {})
        sid = sid if sid and re.fullmatch(r'[a-f0-9]{32}', sid) else uuid.uuid4().hex
        with connect() as db:
            doc_put(db, KIND, sid, studio)
        return jsonify(dict(studio, id=sid))

    @app.post('/api/estudios/<sid>/borrar')
    def sd_delete(sid):
        with connect() as db:
            db.execute('DELETE FROM rediseno_datos WHERE tipo=? AND id=?', (KIND, sid))
        return jsonify(ok=True)

    @app.get('/api/estudios/<sid>/exportar')
    def sd_export(sid):
        """Ficha abierta y portable (por ejemplo, el inventario de tu home studio para compartirlo)."""
        with connect() as db:
            studio = doc_get(db, KIND, sid)
        if not studio:
            raise ValueError('Ese estudio no existe.')
        payload = json.dumps(dict(formato=FORMAT, estudio=studio), ensure_ascii=False, indent=2).encode('utf-8')
        name = re.sub(r'[^\w .-]+', '', studio.get('nombre', 'Estudio')).strip() or 'Estudio'
        return send_file(io.BytesIO(payload), as_attachment=True, download_name=f'{name}.studio.json', mimetype='application/json')

    @app.post('/api/estudios/importar')
    def sd_import():
        data = request.get_json() or {}
        if data.get('formato') != FORMAT or not isinstance(data.get('estudio'), dict):
            raise ValueError('Elegí una ficha de estudio de AudioTaller (.studio.json).')
        studio = clean_studio(data['estudio'])
        studio['fuente'] = studio['fuente'] if studio['fuente'] == 'Confirmado por el estudio' else 'Cargado por mí'
        sid = uuid.uuid4().hex
        with connect() as db:
            doc_put(db, KIND, sid, studio)
        return jsonify(dict(studio, id=sid))

    @app.get('/api/estudios/planes')
    def sd_plans():
        """Canciones con plan de grabación, para elegir contra cuál comparar los estudios."""
        with connect() as db:
            plans = doc_list(db, PLAN_KIND)
            rows = [dict(r) for r in db.execute('SELECT c.id,c.titulo,a.nombre AS artista FROM canciones c JOIN artistas a ON a.id=c.artista_id')] if plans else []
        return jsonify([dict(r, fuentes=len(plans[r['id']].get('fuentes', []))) for r in rows if r['id'] in plans and plans[r['id']].get('fuentes')])

    @app.get('/api/estudios/compatibilidad/<song>')
    def sd_compatibility(song):
        with connect() as db:
            plan = doc_get(db, PLAN_KIND, song)
            studios = [dict(clean_studio(v), id=k) for k, v in doc_list(db, KIND).items()]
        if not plan or not plan.get('fuentes'):
            raise ValueError('Esa canción todavía no tiene un plan de grabación con fuentes.')
        plan = clean_plan(plan)
        results = [dict(estudio=s, **evaluate(s, plan)) for s in studios]
        results.sort(key=lambda r: (RANK[r['veredicto']], -r['cobertura'], not r['estudio']['favorito'], r['estudio']['nombre'].lower()))
        return jsonify(requisitos={k: v for k, v in plan_requirements(plan).items() if k != 'microfonos'}, resultados=results)
