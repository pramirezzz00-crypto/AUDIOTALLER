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
    if not isinstance(data, dict) or not isinstance(data.get('proyecto'), dict):
        raise ValueError('La respuesta del formulario no es válida.')
    # Recorta en vez de rechazar: un dato largo del artista no debe impedir recibir el resto.
    text_of = lambda value, size=200: (value if isinstance(value, str) else '')[:size].strip()
    project = data['proyecto']
    image = project.get('imagen') if isinstance(project.get('imagen'), str) else ''
    if image and not image.startswith('data:image/jpeg;base64,') and not image.startswith('data:image/png;base64,'):
        image = ''
    people = []
    for person in (data.get('personas') if isinstance(data.get('personas'), list) else [])[:40]:
        if not isinstance(person, dict):
            continue
        row = {k: text_of(person.get(k)) for k in ('nombre', 'nombre_legal', 'cuit', 'nacionalidad', 'email', 'telefono', 'instrumentos',
                                                   'sadaic_estado', 'sadaic', 'ipi', 'aadi_estado', 'aadi')}
        row['roles'] = [r for r in (person.get('roles') if isinstance(person.get('roles'), list) else []) if isinstance(r, str)][:6]
        if row['nombre']:
            people.append(row)
    platforms = data.get('plataformas') if isinstance(data.get('plataformas'), dict) else {}
    contact = data.get('contacto') if isinstance(data.get('contacto'), dict) else {}
    return dict(proyecto=dict({k: text_of(project.get(k)) for k in ('nombre', 'tipo_proyecto', 'genero', 'localidad', 'provincia', 'pais', 'sello')},
                              bio=text_of(project.get('bio'), 2000), imagen=image[:2_800_000]),
                personas=people, plataformas={k: text_of(v, 300) for k, v in list(platforms.items())[:12] if isinstance(k, str)},
                contacto={k: text_of(contact.get(k)) for k in ('nombre', 'whatsapp', 'email')},
                primer_lanzamiento=bool(data.get('primer_lanzamiento')))


def register_artist_forms(app, connect, make_publisher, run):
    @app.get('/api/portal/formularios')
    def af_list():
        artist = request.args.get('artista_id', '')
        with connect() as db:
            rows = [dict(v, id=k) for k, v in doc_list(db, KIND).items() if not artist or v.get('artista_id') == artist]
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
        with connect() as db:
            artist = dict(required_row(db, 'artistas', artist_id))
        publisher = make_publisher()

        def create(progress):
            # Si esta versión trae una web o reglas nuevas (como el formulario), se suben antes de crear el enlace.
            publisher.ensure_site_current(progress)
            progress('Creando el enlace privado…')
            identity = uuid.uuid4().hex
            expires = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=days)
            payload = dict(estado='pendiente', artistName=artist['nombre'][:150], producerName=publisher.config.get('producerName', '')[:150],
                           color=publisher.config.get('color', ''), expiresAt=expires, creadoEn=datetime.now(timezone.utc).replace(microsecond=0))
            publisher.google(form_url(publisher, identity) + '?currentDocument.exists=false', 'PATCH', {'fields': fields(payload)})
            url = 'https://' + publisher.config['siteId'] + '.web.app/f/' + identity
            with connect() as db:
                doc_put(db, KIND, identity, dict(artista_id=artist_id, url=url, proyecto=publisher.config['projectId'], estado='pendiente',
                                                 vence=expires.isoformat(), creado=datetime.now(timezone.utc).isoformat()))
            return dict(id=identity, url=url, vence=expires.isoformat())
        return run('formulario', create)

    @app.post('/api/portal/formularios/<identity>/buscar')
    def af_fetch(identity):
        with connect() as db:
            local = doc_get(db, KIND, identity)
        if not local:
            raise ValueError('Ese pedido no existe.')
        if local.get('estado') in ('recibido', 'importado'):
            return jsonify(dict(local, id=identity))
        publisher = make_publisher()
        if local.get('proyecto') != publisher.config['projectId']:
            raise ValueError('Conectá el proyecto del portal donde se creó este pedido.')
        try:
            remote = publisher.google(form_url(publisher, identity))[2]
        except CloudError as error:
            if error.status != 404:
                raise
            remote = None
        if not remote:
            local['estado'] = 'vencido' if local.get('estado') == 'pendiente' else local.get('estado')
            with connect() as db:
                doc_put(db, KIND, identity, local)
            return jsonify(dict(local, id=identity))
        values = decode(remote)
        if values.get('estado') != 'enviado':
            return jsonify(dict(local, id=identity))
        local.update(estado='recibido', respuesta=clean_answer(values.get('respuesta', '')), recibido=str(values.get('enviadoEn', '')))
        with connect() as db:
            doc_put(db, KIND, identity, local)
        return jsonify(dict(local, id=identity))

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
        local['estado'] = 'importado' if imported else 'anulado'
        local.pop('respuesta', None)   # lo importado ya está en la ficha; no se guarda una segunda copia de datos personales
        with connect() as db:
            doc_put(db, KIND, identity, local)
        return jsonify(ok=True)
