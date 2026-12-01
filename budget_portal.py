"""Presupuesto compartido por el Portal del artista: el artista (o cada integrante de la banda) lo ve, lo descarga y
lo ACEPTA, lo rechaza o pide un ajuste. Queda un aval de quién aceptó, qué versión y cuándo (trazabilidad contractual).

AudioTaller crea `budgets/<id>` en el Firestore del productor (con su OAuth). Cada destinatario entra con su propio
correo y contraseña del portal y responde en `budgets/<id>/respuestas/<uid>` (las reglas solo le dejan escribir la suya,
para la versión vigente). Si el productor reenvía con un ajuste, la versión sube y las respuestas anteriores quedan
como historial. Con varios destinatarios: «Aceptado» cuando aceptan todos; «Aceptado parcialmente» si falta alguno.
"""
import json
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from flask import jsonify, request

from cloud_auth import CloudError, http_request
from cloud_portal import decode, fields
from portal_access import index_many, known_password, log_event, phones, remember_passwords
from redesign import doc_get, doc_put

DECISIONS = ('aceptado', 'rechazado', 'ajuste')


def budget_url(publisher, identity, sub=''):
    return 'https://firestore.googleapis.com/v1/projects/' + publisher.config['projectId'] + '/databases/(default)/documents/budgets/' + identity + sub


def portal_state(portal):
    """Estado del presupuesto según las respuestas de la versión vigente."""
    if not portal:
        return ''
    rev = portal.get('revision', 1)
    members = portal.get('miembros', {})
    answers = {uid: a for uid, a in (portal.get('respuestas') or {}).items() if a.get('revision') == rev}
    decisions = [answers.get(uid, {}).get('decision') for uid in members]
    if members and all(d == 'aceptado' for d in decisions):
        return 'Aceptado'
    if any(d == 'ajuste' for d in decisions):
        return 'Ajuste pedido'
    if any(d == 'rechazado' for d in decisions):
        return 'Rechazado'
    if any(d == 'aceptado' for d in decisions):
        return 'Aceptado parcialmente'
    return 'Enviado'


def account_for(publisher, email, progress, saved=''):
    """Cuenta del portal para un correo: nueva con contraseña generada o la que ya tenía (se busca con el OAuth del productor)."""
    key = publisher.config['apiKey']
    password = secrets.token_hex(9)
    try:
        account = http_request('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + key, 'POST',
                               {'email': email, 'password': password, 'returnSecureToken': True})[2]
        return account['localId'], password
    except CloudError as error:
        if getattr(error, 'code', '') != 'EMAIL_EXISTS':
            raise
    progress('El correo ' + email + ' ya tiene acceso al portal: se usa su contraseña de siempre.')
    password = saved
    found = publisher.google('https://identitytoolkit.googleapis.com/v1/projects/' + publisher.config['projectId'] + '/accounts:lookup', 'POST', {'email': [email]})[2]
    users = found.get('users') or []
    if not users:
        raise ValueError('No se pudo encontrar la cuenta de ' + email + '.')
    return users[0]['localId'], password


def budget_payload(doc, calc, scope, producer):
    """Lo que ve el artista: ítems por bloque, totales, condiciones y notas (sin datos internos del productor)."""
    rate = doc['cotizacion']
    cur = doc['moneda_pdf'] if rate else doc['moneda']
    conv = (lambda v: v) if cur == doc['moneda'] else (lambda v: v * rate if doc['moneda'] == 'USD' else v / rate)
    blocks = [dict(titulo=b['titulo'], total=round(conv(b['total']), 2), items=[dict(concepto=i['concepto'], cantidad=i['cantidad'], unidad=i['unidad'],
                   valor=round(conv(i['valor']), 2), factor=i['factor'], total=round(conv(i['total']), 2)) for i in b['items']]) for b in calc['bloques']]
    return dict(titulo=doc['titulo'], numero=doc.get('numero', ''), alcance=scope, moneda=cur, bloques=blocks, subtotal=round(conv(calc['subtotal']), 2),
                descuento=round(conv(calc['descuento']), 2), descuento_pct=doc['descuento'], impuesto=round(conv(calc['impuesto']), 2),
                impuesto_nombre=doc['impuesto_nombre'], impuesto_pct=doc['impuesto'], total=round(conv(calc['total']), 2),
                adelanto=round(conv(calc['adelanto']), 2), adelanto_pct=doc['adelanto'], moneda_pago=doc['moneda_pago'],
                validez=doc['validez']['dias'] if doc['validez']['mostrar'] else 0, plan=doc.get('plan', ''), notas=doc.get('notas', ''), productor=producer)


def register_budget_portal(app, connect, make_publisher, run, data_folder=None):
    from budgets import compute, songs_in_scope

    @app.post('/api/presupuestos/<bid>/compartir')
    def budget_share(bid):
        data = request.get_json() or {}
        emails = []
        for mail in [data.get('email', '')] + list(data.get('miembros') or []):
            mail = str(mail).strip().lower()
            if re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', mail) and len(mail) <= 254 and mail not in emails:
                emails.append(mail)
        if not emails:
            raise ValueError('Ingresá el correo del artista (y de cada integrante, si es una banda).')
        if len(emails) > 20:
            raise ValueError('Hasta 20 destinatarios por presupuesto.')
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            if not doc:
                raise ValueError('No encuentro ese presupuesto.')
            songs, scope = songs_in_scope(db, doc)
        calc = compute(doc, songs)
        publisher = make_publisher()

        def share(progress):
            publisher.check_ready(); publisher.ensure_site_current(progress)
            portal = dict(doc.get('portal') or {})
            identity = portal.get('id') or uuid.uuid4().hex
            members = dict(portal.get('miembros') or {})
            passwords = {}
            known = {mail: uid for uid, mail in members.items()}
            for mail in emails:
                if mail in known:
                    continue
                progress('Preparando el acceso de ' + mail + '…')
                saved = known_password(data_folder, publisher.config['projectId'], mail) if data_folder else ''
                uid, password = account_for(publisher, mail, progress, saved)
                members[uid] = mail
                if password:
                    passwords[mail] = password
            members = {uid: mail for uid, mail in members.items() if mail in emails}   # quien se quitó ya no puede verlo
            revision = int(portal.get('revision', 0)) + 1
            payload = dict(title=doc['titulo'], producerName=publisher.config.get('producerName', ''), color=publisher.config.get('color', ''),
                           revision=revision, revoked=False, members=members, sentAt=datetime.now(timezone.utc),
                           expiresAt=datetime.now(timezone.utc) + timedelta(days=3650),
                           data=json.dumps(budget_payload(doc, calc, scope, publisher.config.get('producerName', '')), ensure_ascii=False))
            progress('Publicando el presupuesto en el portal…')
            publisher.google(budget_url(publisher, identity), 'PATCH', {'fields': fields(payload)})
            url = 'https://' + publisher.config['siteId'] + '.web.app/b/' + identity
            history = list(portal.get('envios', [])) + [dict(revision=revision, fecha=datetime.now().isoformat(timespec='seconds'), destinatarios=list(members.values()))]
            portal.update(id=identity, url=url, miembros=members, revision=revision, enviado=datetime.now().isoformat(timespec='seconds'), envios=history[-50:],
                          proyecto=publisher.config['projectId'])
            if data_folder:
                remember_passwords(data_folder, publisher.config['projectId'], {m: p for m, p in passwords.items()})
            index_many(publisher, members, dict(tipo='presupuesto', id=identity, titulo=doc['titulo'], url=url), progress=progress)
            with connect() as db:
                fresh = doc_get(db, 'presupuesto', bid, {})
                fresh['portal'] = portal
                fresh['estado'] = 'Enviado'
                doc_put(db, 'presupuesto', bid, fresh)
                log_event(db, 'presupuesto', 'Enviado' if revision == 1 else f'Reenviado (versión {revision})', doc['titulo'], members.values(), url)
            saved = {m: known_password(data_folder, publisher.config['projectId'], m) for m in members.values()} if data_folder else {}
            return dict(url=url, revision=revision, accesos=[dict(email=m, password=passwords.get(m) or saved.get(m, '')) for m in members.values()],
                        mensaje=f'Presupuesto enviado (versión {revision}). Cada destinatario lo ve en el portal con su correo y contraseña.')
        return run('presupuesto', share)

    def sync_budget(bid, publisher):
        """Trae del portal lo que respondió cada destinatario y actualiza el estado del presupuesto."""
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
        portal = (doc or {}).get('portal')
        if not portal:
            raise ValueError('Este presupuesto todavía no se compartió por el portal.')
        if portal.get('proyecto') and portal['proyecto'] != publisher.config['projectId']:
            raise ValueError('Conectá el proyecto del portal donde se compartió este presupuesto.')
        page = publisher.google(budget_url(publisher, portal['id'], '/respuestas?pageSize=100'))[2]
        answers = dict(portal.get('respuestas') or {})
        news = []
        for document in page.get('documents', []):
            uid = document['name'].rsplit('/', 1)[-1]
            value = decode(document)
            if uid not in portal.get('miembros', {}) or value.get('decision') not in DECISIONS:
                continue
            entry = dict(email=portal['miembros'][uid], decision=value['decision'], comentario=str(value.get('comentario', ''))[:2000],
                         revision=int(value.get('revision', 0)), fecha=str(value.get('createdAt', '')))
            history = list((answers.get(uid) or {}).get('historial', []))
            old = answers.get(uid) or {}
            if old and (old.get('revision'), old.get('decision'), old.get('fecha')) != (entry['revision'], entry['decision'], entry['fecha']):
                history.append({k: old[k] for k in ('decision', 'comentario', 'revision', 'fecha') if k in old})
            entry['historial'] = history[-20:]
            if (old.get('revision'), old.get('decision'), old.get('fecha')) != (entry['revision'], entry['decision'], entry['fecha']):
                news.append(entry)
            answers[uid] = entry
        portal['respuestas'] = answers
        state = portal_state(portal)
        with connect() as db:
            fresh = doc_get(db, 'presupuesto', bid, {})
            fresh['portal'] = portal
            if state:
                fresh['estado'] = state
            doc_put(db, 'presupuesto', bid, fresh)
            labels = dict(aceptado='Aceptado', rechazado='Rechazado', ajuste='Ajuste pedido')
            for entry in news:
                log_event(db, 'presupuesto', labels[entry['decision']] + ' por ' + entry['email'], doc.get('titulo', ''), [entry['email']], entry['comentario'])
        return dict(estado=state, respuestas=answers, revision=portal.get('revision', 1), nuevas=news, titulo=doc.get('titulo', ''))

    @app.post('/api/presupuestos/<bid>/respuestas')
    def budget_answers(bid):
        result = sync_budget(bid, make_publisher())
        return jsonify(estado=result['estado'], respuestas=result['respuestas'], revision=result['revision'])

    @app.post('/api/portal/sincronizar')
    def portal_sync_all():
        """«Revisar respuestas del portal»: trae las devoluciones de las playlists y las respuestas de los presupuestos.

        Lo usa el botón de Inicio y también se corre solo cada algunos minutos mientras AudioTaller está abierto,
        así el estado de cada presupuesto cambia sin que el productor tenga que hacer nada.
        """
        from flask import current_app
        publisher = make_publisher()
        out = dict(devoluciones=0, presupuestos=[], errores=[])
        try:
            response = current_app.view_functions['feedback_sync']()
            out['devoluciones'] = (response.get_json() or {}).get('nuevas', 0)
        except Exception as error:
            out['errores'].append('Devoluciones: ' + (str(error) if isinstance(error, ValueError) else 'no se pudieron traer.'))
        with connect() as db:
            from redesign import doc_list
            shared = [bid for bid, b in doc_list(db, 'presupuesto').items()
                      if (b.get('portal') or {}).get('id') and not b['portal'].get('retirado') and b['portal'].get('proyecto') in ('', None, publisher.config['projectId'])]
            trashed = {r[0] for r in db.execute("SELECT id FROM entidades_papelera WHERE tipo='presupuesto'")}
        labels = dict(aceptado='aceptó', rechazado='rechazó', ajuste='pidió un ajuste en')
        for bid in shared:
            if bid in trashed:
                continue
            try:
                result = sync_budget(bid, publisher)
            except Exception as error:
                out['errores'].append(result_title(bid) + ': ' + (str(error) if isinstance(error, ValueError) else 'no se pudo revisar.'))
                continue
            for entry in result['nuevas']:
                out['presupuestos'].append(dict(id=bid, titulo=result['titulo'], email=entry['email'], decision=entry['decision'], comentario=entry['comentario'],
                                                texto=f"{entry['email']} {labels[entry['decision']]} «{result['titulo']}»", estado=result['estado']))
        try:
            from portal_access import backfill_playlists
            backfill_playlists(connect, publisher)
        except Exception:
            pass   # la portada se completa en la próxima revisión
        return jsonify(out)

    def result_title(bid):
        with connect() as db:
            return doc_get(db, 'presupuesto', bid, {}).get('titulo', 'Presupuesto')

    @app.post('/api/portal/accesos/clave')
    def portal_new_password():
        """Contraseña nueva para un acceso del portal (si el artista la olvidó). Queda guardada cifrada en esta PC."""
        mail = str((request.get_json() or {}).get('email', '')).strip().lower()
        if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', mail):
            raise ValueError('Elegí el correo de la persona.')
        publisher = make_publisher()
        base = 'https://identitytoolkit.googleapis.com/v1/projects/' + publisher.config['projectId']
        users = publisher.google(base + '/accounts:lookup', 'POST', {'email': [mail]})[2].get('users') or []
        if not users:
            raise ValueError('Ese correo todavía no tiene acceso al portal. Se crea al compartirle una playlist o un presupuesto.')
        password = secrets.token_hex(6)
        publisher.google(base + '/accounts:update', 'POST', {'localId': users[0]['localId'], 'password': password})
        if data_folder:
            remember_passwords(data_folder, publisher.config['projectId'], {mail: password})
        with connect() as db:
            log_event(db, 'acceso', 'Contraseña nueva', mail, [mail])
        return jsonify(email=mail, password=password)

    @app.post('/api/presupuestos/<bid>/retirar')
    def budget_unshare(bid):
        """Deja de mostrarse en el portal (las respuestas recibidas quedan como registro)."""
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
        portal = (doc or {}).get('portal')
        if not portal:
            raise ValueError('Este presupuesto no está en el portal.')
        publisher = make_publisher()
        publisher.google(budget_url(publisher, portal['id']) + '?updateMask.fieldPaths=revoked', 'PATCH', {'fields': fields(dict(revoked=True))})
        index_many(publisher, portal.get('miembros', {}), remove=('presupuesto', portal['id']))
        with connect() as db:
            fresh = doc_get(db, 'presupuesto', bid, {})
            fresh['portal'] = dict(portal, retirado=datetime.now().isoformat(timespec='seconds'))
            doc_put(db, 'presupuesto', bid, fresh)
            log_event(db, 'presupuesto', 'Retirado del portal', doc.get('titulo', ''), portal.get('miembros', {}).values())
        return jsonify(ok=True)

    @app.get('/api/presupuestos/<bid>/accesos')
    def budget_access(bid):
        """Enlace y datos de acceso de cada destinatario (para copiar, WhatsApp o correo), siempre disponibles."""
        with connect() as db:
            doc = doc_get(db, 'presupuesto', bid, None)
            contacts = phones(db)
        portal = (doc or {}).get('portal') or {}
        if not portal.get('id'):
            raise ValueError('Este presupuesto todavía no se compartió por el portal.')
        project = portal.get('proyecto', '')
        return jsonify(url=portal['url'], titulo=doc.get('titulo', ''), retirado=bool(portal.get('retirado')),
                       accesos=[dict(email=m, password=known_password(data_folder, project, m) if data_folder else '', **contacts.get(m, {})) for m in portal.get('miembros', {}).values()])
