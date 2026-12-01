"""Las dos caras del Portal del artista.

- Cara del artista: cada cuenta (un correo) tiene en Firestore `accesos/<uid>` con la lista de lo que puede ver
  (playlists y presupuestos) y su enlace. Al entrar a la portada del portal con su correo y contraseña ve todo junto.
- Cara del productor (en AudioTaller): por persona, su usuario, su contraseña (guardada cifrada en esta PC, nunca en
  Firestore ni en SQLite), sus playlists y presupuestos activos y el enlace de cada uno. Más un registro de todo lo
  que se compartió, se actualizó o se retiró (trazabilidad).
"""
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

from flask import jsonify

from cloud_auth import CloudError, CredentialStore
from redesign import doc_get, doc_list, doc_put

LOG_LIMIT = 2000


def vault(data_folder):
    return CredentialStore(Path(data_folder()) / 'portal-accesos.dpapi')


def remember_passwords(data_folder, project, passwords):
    """Guarda las contraseñas nuevas del portal (cifradas) para poder volver a pasarlas: una cuenta por correo."""
    passwords = {mail: pw for mail, pw in (passwords or {}).items() if pw}
    if not passwords:
        return
    store = vault(data_folder)
    values = store.read()
    for mail, password in passwords.items():
        values[project + ':' + mail.strip().lower()] = password
    store.write(values)


def known_password(data_folder, project, mail):
    try:
        return vault(data_folder).read().get(project + ':' + mail.strip().lower(), '')
    except Exception:   # sin almacén disponible (otra PC u otro sistema): se muestra vacío
        return ''


def log_event(db, kind, action, title, people=(), detail=''):
    """Registro local de lo que pasa en el portal (qué se compartió, con quién y cuándo)."""
    doc = doc_get(db, 'portal_registro', 'log', {})
    rows = list(doc.get('eventos', []))
    rows.append(dict(fecha=datetime.now().isoformat(timespec='seconds'), tipo=kind, accion=action, titulo=str(title)[:200],
                     personas=[str(p) for p in people][:30], detalle=str(detail)[:500]))
    doc_put(db, 'portal_registro', 'log', dict(eventos=rows[-LOG_LIMIT:]))


def access_url(publisher, uid):
    return 'https://firestore.googleapis.com/v1/projects/' + publisher.config['projectId'] + '/databases/(default)/documents/accesos/' + quote(uid, safe='')


def index_update(publisher, uid, email, item=None, remove=None):
    """Suma (o quita) un elemento de lo que ve una cuenta en la portada del portal. item: tipo, id, titulo, url."""
    from cloud_portal import decode, fields
    try:
        current = decode(publisher.google(access_url(publisher, uid))[2])
    except CloudError as error:
        if error.status != 404:
            raise
        current = {}
    try:
        items = json.loads(current.get('items') or '[]')
    except ValueError:
        items = []
    key = lambda x: (x.get('tipo'), x.get('id'))
    if remove:
        items = [x for x in items if key(x) != remove]
    if item:
        items = [x for x in items if key(x) != key(item)] + [dict(item, fecha=datetime.now().isoformat(timespec='seconds'))]
    publisher.google(access_url(publisher, uid), 'PATCH', {'fields': fields(dict(email=email, items=json.dumps(items[-200:], ensure_ascii=False),
                                                                                    updatedAt=datetime.now(timezone.utc)))})


def index_many(publisher, members, item=None, remove=None, progress=None):
    """Actualiza el índice de varias cuentas sin frenar la operación principal si alguna falla."""
    failed = []
    for uid, mail in (members or {}).items():
        try:
            index_update(publisher, uid, mail, item, remove)
        except Exception:
            failed.append(mail)
    if failed and progress:
        progress('No se pudo actualizar la portada de: ' + ', '.join(failed))
    return failed


def register_portal_access(app, connect, data_folder):
    @app.get('/api/portal/accesos')
    def portal_access_overview():
        """Cara del productor: personas con su acceso y lo que ve cada una, más el registro."""
        people = {}

        def person(mail):
            mail = mail.strip().lower()
            return people.setdefault(mail, dict(email=mail, playlists=[], presupuestos=[], proyectos=set()))

        with connect() as db:
            rows = [dict(r) for r in db.execute('''SELECT p.id,p.playlist_id,p.proyecto,p.email,p.url,p.estado,p.actualizado,l.nombre
                FROM portal_publicaciones p LEFT JOIN playlists l ON l.id=p.playlist_id ORDER BY p.actualizado DESC''')]
            members = {r['id']: (doc_get(db, 'portal_miembros', r['id'], {}) or {}).get('miembros', {}) for r in rows}
            options = {r['playlist_id']: doc_get(db, 'playlist_opc', r['playlist_id'], {}) for r in rows}
            budgets = doc_list(db, 'presupuesto')
            trashed = {r[0] for r in db.execute("SELECT id FROM entidades_papelera WHERE tipo='presupuesto'")}
            log = list(reversed(doc_get(db, 'portal_registro', 'log', {}).get('eventos', [])))
            contacts = phones(db)
        for r in rows:
            entry = dict(id=r['playlist_id'], titulo=r['nombre'] or 'Playlist', url=r['url'], estado=r['estado'], fecha=r['actualizado'] or '',
                         vence=options.get(r['playlist_id'], {}).get('vence', ''), archivada=bool(options.get(r['playlist_id'], {}).get('archivada')))
            for mail in [r['email']] + list(members.get(r['id'], {}).values()):
                p = person(mail); p['playlists'].append(entry); p['proyectos'].add(r['proyecto'])
        for bid, b in budgets.items():
            portal = b.get('portal') or {}
            if not portal.get('id') or bid in trashed:
                continue
            answers = portal.get('respuestas') or {}
            for uid, mail in (portal.get('miembros') or {}).items():
                a = answers.get(uid) or {}
                p = person(mail)
                p['presupuestos'].append(dict(id=bid, titulo=b.get('titulo', 'Presupuesto'), numero=b.get('numero', ''), url=portal.get('url', ''),
                                              estado=b.get('estado', ''), retirado=bool(portal.get('retirado')), revision=portal.get('revision', 1),
                                              respuesta=a.get('decision', '') if a.get('revision') == portal.get('revision', 1) else '',
                                              fecha=portal.get('enviado', '')))
                p['proyectos'].add(portal.get('proyecto', ''))
        try:
            passwords = vault(data_folder).read()
        except Exception:
            passwords = {}
        out = []
        for mail, p in sorted(people.items()):
            password = next((passwords[k + ':' + mail] for k in p['proyectos'] if passwords.get(k + ':' + mail)), '')
            out.append(dict(email=mail, password=password, playlists=p['playlists'], presupuestos=p['presupuestos'], **contacts.get(mail, {}),
                            activos=sum(1 for x in p['playlists'] if x['estado'] == 'Publicado' and not x['archivada'])
                            + sum(1 for x in p['presupuestos'] if not x['retirado'])))
        return jsonify(personas=out, registro=log[:500])


def backfill_playlists(connect, publisher):
    """Las playlists publicadas antes de la 0.4.0 no figuraban en la portada «Mi portal»: se suman una vez."""
    from cloud_portal import decode
    with connect() as db:
        done = set(doc_get(db, 'portal_registro', 'indexadas', {}).get('ids', []))
        rows = [dict(r) for r in db.execute('''SELECT p.id, p.url, l.nombre FROM portal_publicaciones p LEFT JOIN playlists l ON l.id=p.playlist_id
            WHERE p.proyecto=? AND p.estado='Publicado' ''', (publisher.config['projectId'],))]
    for row in rows:
        if row['id'] in done:
            continue
        portal = decode(publisher.get_document(row['id']) or {})
        accounts = {portal.get('artistUid', ''): portal.get('artistEmail', ''), **(portal.get('memberEmails') or {})}
        index_many(publisher, {k: v for k, v in accounts.items() if k}, dict(tipo='playlist', id=row['id'], titulo=row['nombre'] or 'Playlist', url=row['url']))
        done.add(row['id'])
    with connect() as db:
        doc_put(db, 'portal_registro', 'indexadas', dict(ids=sorted(done)))


def phones(db):
    """Teléfono de cada correo cargado en los artistas (integrantes y contacto), para abrir WhatsApp."""
    out = {}
    for doc in doc_list(db, 'artista').values():
        contact = doc.get('contacto') if isinstance(doc.get('contacto'), dict) else {}
        if contact.get('email'):
            out.setdefault(contact['email'].strip().lower(), dict(telefono=contact.get('whatsapp') or contact.get('telefono', ''), nombre=contact.get('nombre', '')))
        for p in doc.get('personas', []) or []:
            if isinstance(p, dict) and p.get('email'):
                out.setdefault(p['email'].strip().lower(), dict(telefono=p.get('telefono', ''), nombre=p.get('nombre', '')))
    return out
