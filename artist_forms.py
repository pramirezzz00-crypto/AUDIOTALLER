"""Formulario para que el artista complete su ficha desde el portal (enlace privado con vencimiento).

AudioTaller crea un documento `forms/<id>` en el Firestore del productor (con su OAuth, que no pasa por las reglas).
El artista lo abre en https://<sitio>.web.app/f/<id>, sin cuenta, y lo envía una sola vez (lo controlan las reglas).
AudioTaller descarga la respuesta, el productor la revisa e importa dato por dato y el documento se borra del portal.
Localmente se guarda en `rediseno_datos` (tipo `formulario_artista`), sin migraciones.
"""
import json
import uuid
from datetime import datetime, timedelta, timezone

from flask import jsonify, request

from cloud_portal import CloudError, decode, fields
from redesign import doc_get, doc_list, doc_put, required_row

KIND = 'formulario_artista'
DAYS = (3, 7, 15, 30)
MAX_ANSWER = 700_000


def form_url(publisher, identity):
    return 'https://firestore.googleapis.com/v1/projects/' + publisher.config['projectId'] + '/databases/(default)/documents/forms/' + identity


def clean_answer(text):
    """La respuesta llega de un formulario público: se valida forma y tamaño antes de guardarla."""
    if not isinstance(text, str) or len(text) > MAX_ANSWER:
        raise ValueError('La respuesta del formulario no es válida.')
    try:
        data = json.loads(text)
    except ValueError:
        raise ValueError('La respuesta del formulario no es válida.')
    if not isinstance(data, dict):
        raise ValueError('La respuesta del formulario no es válida.')
    # El proyecto es opcional: el productor puede pedir solo los datos de un músico.
    # Recorta en vez de rechazar: un dato largo del artista no debe impedir recibir el resto.
    text_of = lambda value, size=200: (value if isinstance(value, str) else '')[:size].strip()
    project = data.get('proyecto') if isinstance(data.get('proyecto'), dict) else {}
    picture = lambda value: value if isinstance(value, str) and value.startswith(('data:image/jpeg;base64,', 'data:image/png;base64,')) else ''
    image = picture(project.get('imagen'))
    people = []
    for person in (data.get('personas') if isinstance(data.get('personas'), list) else [])[:40]:
        if not isinstance(person, dict):
            continue
        row = {k: text_of(person.get(k)) for k in ('nombre', 'nombre_legal', 'cuit', 'nacionalidad', 'email', 'telefono',
                                                   'sadaic_estado', 'sadaic', 'ipi', 'aadi_estado', 'aadi', 'capif')}
        row['instrumentos'] = text_of(person.get('instrumentos'), 600)
        row['roles'] = [r for r in (person.get('roles') if isinstance(person.get('roles'), list) else []) if isinstance(r, str)][:6]
        row['foto'] = picture(person.get('foto'))[:900_000]   # la foto es de la persona, no solo del proyecto
        if row['nombre']:
            people.append(row)
    platforms = data.get('plataformas') if isinstance(data.get('plataformas'), dict) else {}
    contact = data.get('contacto') if isinstance(data.get('contacto'), dict) else {}
    mode = data.get('modo') if data.get('modo') in ('solista', 'integrante') else ''
    if mode:
        # Formulario según el tipo (versión 3): una persona con sus datos individuales; el tipo y el nombre del proyecto
        # los fija el productor y no llegan del artista. Se lleva a la forma de siempre para revisar e importar dato por dato.
        profile = data.get('perfil') if isinstance(data.get('perfil'), dict) else {}
        place = data.get('ubicacion') if isinstance(data.get('ubicacion'), dict) else {}
        manager = data.get('manager') if isinstance(data.get('manager'), dict) else {}
        person = people[:1]
        if mode == 'solista':
            project = dict(genero=profile.get('genero'), sello=profile.get('sello'), bio=profile.get('bio'), localidad=place.get('localidad'),
                           provincia=place.get('provincia'), pais=place.get('pais'), imagen=(person[0].get('foto') if person else ''))
        else:
            project = {}
        contact = dict(nombre=manager.get('nombre', ''), manager_nombre=manager.get('nombre', ''), manager_telefono=manager.get('telefono', ''),
                       manager_email=manager.get('email', ''))
        people = person
    if mode:
        image = picture(project.get('imagen'))
    return dict(proyecto=dict({k: text_of(project.get(k)) for k in ('nombre', 'tipo_proyecto', 'genero', 'localidad', 'provincia', 'pais', 'sello')},
                              bio=text_of(project.get('bio'), 2000), imagen=image[:2_800_000]),
                personas=people, plataformas={k: text_of(v, 300) for k, v in list(platforms.items())[:12] if isinstance(k, str)},
                contacto={k: text_of(contact.get(k)) for k in ('nombre', 'whatsapp', 'email', 'manager_nombre', 'manager_telefono', 'manager_email')},
                modo=mode, primer_lanzamiento=bool(data.get('primer_lanzamiento')), con_proyecto=bool(project),
                ubicacion={k: text_of((data.get('ubicacion') if isinstance(data.get('ubicacion'), dict) else {}).get(k), 100) for k in ('localidad', 'provincia', 'pais')})


def prefill_of(doc, name):
    """Datos actuales de la ficha para «Pedir actualización» (sin fotos: no entran en un documento de Firestore)."""
    people = [{k: v for k, v in p.items() if k in ('nombre', 'nombre_legal', 'cuit', 'nacionalidad', 'email', 'telefono', 'instrumentos',
                                                    'sadaic_estado', 'sadaic', 'ipi', 'aadi_estado', 'aadi', 'roles')} for p in doc.get('personas', [])]
    return dict(proyecto=dict(nombre=name, tipo_proyecto=doc.get('tipo_proyecto', ''), genero=doc.get('genero', ''), localidad=doc.get('localidad', ''),
                              provincia=doc.get('provincia', ''), pais=doc.get('pais', ''), sello=doc.get('sello', ''), bio=doc.get('bio', '')),
                personas=people, plataformas=doc.get('plataformas', {}), contacto=doc.get('contacto', {}), primer_lanzamiento=doc.get('primer_lanzamiento', False))


def register_artist_forms(app, connect, make_publisher, run):
    @app.get('/api/portal/formularios')
    def af_list():
        artist = request.args.get('artista_id', '')
        with connect() as db:
            rows = [dict({k: x for k, x in v.items() if k != 'respuesta'}, id=k, tiene_respuesta='respuesta' in v)
                    for k, v in doc_list(db, KIND).items() if not artist or v.get('artista_id') == artist]
        now = datetime.now(timezone.utc).isoformat()
        for row in rows:
            if row.get('estado') == 'pendiente' and row.get('vence', '') < now:
                row['estado'] = 'vencido'
        return jsonify(sorted(rows, key=lambda r: r.get('creado', ''), reverse=True))

    @app.post('/api/portal/formularios')
    def af_create():
        data = request.get_json() or {}
        artist_id = str(data.get('artista_id', ''))
        days = int(data.get('dias', 15)) if str(data.get('dias', 15)).isdigit() else 0
        if days not in DAYS:
            raise ValueError('Elegí un vencimiento de 3, 7, 15 o 30 días.')
        with_project = data.get('con_proyecto', True) is not False
        mode = data.get('modo') if data.get('modo') in ('solista', 'integrantes') else ''
        with connect() as db:
            artist = dict(required_row(db, 'artistas', artist_id))
            current = doc_get(db, 'artista', artist_id) if data.get('precargar') else None
            ficha = doc_get(db, 'artista', artist_id) or {}
        prefill = json.dumps(prefill_of(current, artist['nombre']), ensure_ascii=False) if current else ''
        kind_label = str(data.get('tipo_registro') or ficha.get('tipo_proyecto') or ('Solista' if mode == 'solista' else 'Banda'))[:40]
        members = []
        if mode == 'integrantes':
            raw = data.get('integrantes') if isinstance(data.get('integrantes'), list) else []
            members = [dict(nombre=str(m.get('nombre', ''))[:150].strip(), email=str(m.get('email', ''))[:200].strip()) for m in raw if isinstance(m, dict)][:20]
            members = [m for m in members if m['nombre']] or [dict(nombre='', email='')]
        known_platforms = json.dumps(ficha.get('plataformas', {}), ensure_ascii=False)
        group = uuid.uuid4().hex[:12] if mode == 'integrantes' else ''
        publisher = make_publisher()

        def create_typed(progress):
            # Formularios según el tipo de artista: solista (uno) o un enlace individual por integrante, con el proyecto fijo.
            publisher.ensure_site_current(progress)
            created = []
            for member in (members or [dict(nombre=artist['nombre'] if mode == 'solista' else '', email='')]):
                progress('Creando el enlace' + (f" de {member['nombre']}" if member['nombre'] else '') + '…')
                identity = uuid.uuid4().hex
                expires = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=days)
                payload = dict(estado='pendiente', artistName=artist['nombre'][:150], producerName=publisher.config.get('producerName', '')[:150],
                               color=publisher.config.get('color', ''), expiresAt=expires, creadoEn=datetime.now(timezone.utc).replace(microsecond=0),
                               modo='solista' if mode == 'solista' else 'integrante', tipoRegistro=kind_label, proyectoNombre=artist['nombre'][:150],
                               integrante=member['nombre'], integranteEmail=member['email'], plataformas=known_platforms, conProyecto=False, precarga=prefill)
                publisher.google(form_url(publisher, identity) + '?currentDocument.exists=false', 'PATCH', {'fields': fields(payload)})
                url = 'https://' + publisher.config['siteId'] + '.web.app/f/' + identity
                with connect() as db:
                    doc_put(db, KIND, identity, dict(artista_id=artist_id, url=url, proyecto=publisher.config['projectId'], estado='pendiente',
                                                     vence=expires.isoformat(), creado=datetime.now(timezone.utc).isoformat(), con_proyecto=False,
                                                     modo=payload['modo'], tipo_registro=kind_label, integrante=member['nombre'], grupo=group,
                                                     actualizacion=bool(prefill)))
                created.append(dict(id=identity, url=url, vence=expires.isoformat(), integrante=member['nombre']))
            return dict(id=created[0]['id'], url=created[0]['url'], vence=created[0]['vence'], enlaces=created)
        if mode:
            return run('formulario', create_typed)

        def create(progress):
            # Si esta versión trae una web o reglas nuevas (como el formulario), se suben antes de crear el enlace.
            publisher.ensure_site_current(progress)
            progress('Creando el enlace privado…')
            identity = uuid.uuid4().hex
            expires = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=days)
            payload = dict(estado='pendiente', artistName=artist['nombre'][:150], producerName=publisher.config.get('producerName', '')[:150],
                           color=publisher.config.get('color', ''), expiresAt=expires, creadoEn=datetime.now(timezone.utc).replace(microsecond=0),
                           conProyecto=with_project, precarga=prefill)
            publisher.google(form_url(publisher, identity) + '?currentDocument.exists=false', 'PATCH', {'fields': fields(payload)})
            url = 'https://' + publisher.config['siteId'] + '.web.app/f/' + identity
            with connect() as db:
                doc_put(db, KIND, identity, dict(artista_id=artist_id, url=url, proyecto=publisher.config['projectId'], estado='pendiente',
                                                 vence=expires.isoformat(), creado=datetime.now(timezone.utc).isoformat(), con_proyecto=with_project,
                                                 actualizacion=bool(prefill)))
            return dict(id=identity, url=url, vence=expires.isoformat())
        return run('formulario', create)

    def fetch_one(identity, publisher_of):
        """Trae la respuesta de un pedido si el artista ya la envió. Devuelve la copia local actualizada."""
        with connect() as db:
            local = doc_get(db, KIND, identity)
        if not local:
            raise ValueError('Ese pedido no existe.')
        if local.get('estado') != 'pendiente':
            return local   # ya recibido o cerrado: no hace falta el portal
        publisher = publisher_of()
        if local.get('proyecto') != publisher.config['projectId']:
            raise ValueError('Conectá el proyecto del portal donde se creó este pedido.')
        try:
            remote = publisher.google(form_url(publisher, identity))[2]
        except CloudError as error:
            if error.status != 404:
                raise
            remote = None
        if not remote:
            local['estado'] = 'vencido'
        else:
            values = decode(remote)
            if values.get('estado') != 'enviado':
                if local.get('vence', '') < datetime.now(timezone.utc).isoformat():
                    local['estado'] = 'vencido'
                else:
                    return local
            else:
                local.update(estado='recibido', respuesta=clean_answer(values.get('respuesta', '')), recibido=str(values.get('enviadoEn', '')))
        with connect() as db:
            doc_put(db, KIND, identity, local)
        return local

    @app.post('/api/portal/formularios/<identity>/buscar')
    def af_fetch(identity):
        return jsonify(dict(fetch_one(identity, make_publisher), id=identity))

    register_form_detail(app, connect)

    @app.post('/api/portal/formularios/buscar-todas')
    def af_fetch_all():
        """Revisa de una vez todos los pedidos pendientes (botón de Inicio y revisión automática)."""
        with connect() as db:
            pending = [k for k, v in doc_list(db, KIND).items() if v.get('estado') == 'pendiente']
        if not pending:
            return jsonify(revisados=0, nuevos=0)
        publisher = make_publisher()
        news = 0
        for identity in pending:
            try:
                news += fetch_one(identity, lambda: publisher).get('estado') == 'recibido'
            except (ValueError, CloudError):
                continue
        return jsonify(revisados=len(pending), nuevos=news)

    @app.get('/api/portal/formularios/resumen')
    def af_summary():
        """Para Inicio y Artistas: pedidos esperando respuesta y respuestas para importar (sin consultar Internet)."""
        now = datetime.now(timezone.utc).isoformat()
        with connect() as db:
            forms = doc_list(db, KIND)
            names = {r['id']: r['nombre'] for r in db.execute('SELECT id,nombre FROM artistas')}
        rows = []
        for identity, form in forms.items():
            state = 'vencido' if form.get('estado') == 'pendiente' and form.get('vence', '') < now else form.get('estado')
            if state in ('pendiente', 'recibido') and form.get('artista_id') in names:
                rows.append(dict(id=identity, artista_id=form['artista_id'], artista=names[form['artista_id']], estado=state, vence=form.get('vence', '')))
        return jsonify(pendientes=[r for r in rows if r['estado'] == 'pendiente'], recibidos=[r for r in rows if r['estado'] == 'recibido'])

    @app.post('/api/portal/formularios/<identity>/cerrar')
    def af_close(identity):
        """Borra el pedido del portal (después de importar, o para anularlo). La copia local queda como registro."""
        imported = (request.get_json(silent=True) or {}).get('importado') is True
        with connect() as db:
            local = doc_get(db, KIND, identity)
        if not local:
            raise ValueError('Ese pedido no existe.')
        publisher = make_publisher()
        if local.get('proyecto') == publisher.config['projectId']:
            try:
                publisher.google(form_url(publisher, identity), 'DELETE')
            except CloudError as error:
                if error.status != 404:
                    raise
        if imported and local.get('grupo') and (local.get('respuesta') or {}).get('plataformas'):
            with connect() as db:
                siblings = [(k, v) for k, v in doc_list(db, KIND).items() if v.get('grupo') == local['grupo'] and k != identity and v.get('estado') == 'pendiente']
            shared = json.dumps(local['respuesta']['plataformas'], ensure_ascii=False)
            for sibling, _ in siblings:
                try:
                    publisher.google(form_url(publisher, sibling) + '?updateMask.fieldPaths=plataformas&currentDocument.exists=true', 'PATCH',
                                     {'fields': fields(dict(plataformas=shared))})
                except CloudError:
                    continue
        local['estado'] = 'importado' if imported else 'anulado'
        if not imported:
            local.pop('respuesta', None)   # anulado: no se guarda nada
        # Importado: la respuesta queda como registro (historial de lo que mandó el artista y cuándo).
        with connect() as db:
            doc_put(db, KIND, identity, local)
        return jsonify(ok=True)


def register_form_detail(app, connect):
    @app.get('/api/portal/formularios/<identity>')
    def af_detail(identity):
        """Una respuesta guardada (para revisarla otra vez o verla en el historial)."""
        with connect() as db:
            form = doc_get(db, KIND, identity)
        if not form:
            raise ValueError('Ese pedido no existe.')
        return jsonify(dict(form, id=identity))
