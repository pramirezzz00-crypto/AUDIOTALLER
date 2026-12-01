"""Mediateca: todos los archivos de AudioTaller en un solo lugar, para la trazabilidad.

Además de los audios (Catálogo de siempre) reúne videos y tomas (con su tipo de plano), PDF (presupuestos, fichas de
micrófonos, referencias), sesiones de DAW, sesiones de edición y otros archivos vinculados. No copia ni mueve nada:
lee las rutas que ya guardan las producciones y abre los archivos con el programa del sistema.
Cada archivo trae sus «relacionados»: el mismo nombre en otros formatos (por ejemplo, el presupuesto en PDF y en Excel).
"""
import json
from pathlib import Path

from flask import jsonify, request

from redesign import doc_get, doc_list, doc_put

VIDEO = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mxf'}
AUDIO = {'.wav', '.aif', '.aiff', '.mp3', '.flac', '.m4a', '.ogg', '.aac'}
DAW = {'.cpr', '.rpp', '.ptx', '.als', '.song', '.flp', '.npr', '.wpr', '.dawproject', '.logicx', '.bwproject'}
EDIT = {'.prproj', '.drp', '.fcpbundle', '.fcpxml', '.aep', '.veg', '.kdenlive'}
KINDS = ('video', 'pdf', 'daw', 'edicion', 'otros')


def kind_of(path):
    ext = Path(path).suffix.lower()
    if ext in VIDEO:
        return 'video'
    if ext == '.pdf':
        return 'pdf'
    if ext in DAW:
        return 'daw'
    if ext in EDIT:
        return 'edicion'
    return 'otros' if ext not in AUDIO else ''


def related(path, limit=12):
    """El mismo archivo en otros formatos: misma carpeta y mismo nombre, distinta extensión."""
    p = Path(path)
    try:
        if not p.parent.is_dir():
            return []
        stem = p.stem.casefold()
        return sorted(str(x) for x in p.parent.iterdir() if x.is_file() and x.stem.casefold() == stem and x.suffix.lower() != p.suffix.lower())[:limit]
    except OSError:
        return []


def collect(db, data_folder=None):
    """Índice de archivos no-audio con su origen (artista, disco, canción, audiovisual o presupuesto)."""
    items = []
    deleted = {(r['tipo'], r['id']) for r in db.execute('SELECT tipo,id FROM entidades_papelera')}
    songs = {r['id']: dict(r) for r in db.execute('''SELECT c.id,c.titulo,c.artista_id,c.disco_id,a.nombre AS artista,COALESCE(d.nombre,'') AS disco
        FROM canciones c JOIN artistas a ON a.id=c.artista_id LEFT JOIN discos d ON d.id=c.disco_id''')}
    albums = {r['id']: dict(r) for r in db.execute('SELECT d.id,d.nombre,d.artista_id,a.nombre AS artista FROM discos d JOIN artistas a ON a.id=d.artista_id')}
    artists = {r['id']: r['nombre'] for r in db.execute('SELECT id,nombre FROM artistas')}

    def add(path, origin, **extra):
        path = str(path or '').strip()
        if not path:
            return
        kind = extra.pop('kind', None) or kind_of(path)
        if not kind:
            return
        items.append(dict(ruta=path, nombre=Path(path).name, ext=Path(path).suffix.lower().lstrip('.'), tipo=kind, **origin, **extra))

    def song_origin(sid):
        s = songs.get(sid) or {}
        return dict(artista=s.get('artista', ''), artista_id=s.get('artista_id', ''), disco=s.get('disco', ''), disco_id=s.get('disco_id', '') or '',
                    cancion=s.get('titulo', ''), cancion_id=sid if s else '')

    # Sesiones de DAW de cada canción (el «diagrama» es la vista de producción de la canción).
    for row in db.execute('SELECT id,cancion_id,etapa,daw,ruta,creado FROM sesiones'):
        if ('cancion', row['cancion_id']) in deleted:
            continue
        add(row['ruta'], song_origin(row['cancion_id']), kind='daw', detalle=f"{row['daw'] or 'DAW'} · {row['etapa']}", fecha=row['creado'] or '')
    # Archivos vinculados a canciones que no son audio (PDF, imágenes, documentos, videos).
    for row in db.execute("SELECT id,cancion_id,etapa,nombre,ruta,creado FROM archivos WHERE eliminado_en=''"):
        if Path(row['ruta']).suffix.lower() not in AUDIO and ('cancion', row['cancion_id']) not in deleted:
            add(row['ruta'], song_origin(row['cancion_id']), detalle=row['etapa'], fecha=row['creado'] or '')
    # Audiovisual: video final, cortes, tomas (con tipo de plano), referencias, entregas y proyecto de edición.
    for vid, v in doc_list(db, 'audiovisual').items():
        if ('audiovisual', vid) in deleted:
            continue
        first = (v.get('canciones') or [''])[0]
        origin = dict(song_origin(first) if first else dict(artista=artists.get(v.get('artista_id', ''), ''), artista_id=v.get('artista_id', ''), disco='', disco_id='', cancion='', cancion_id=''),
                      audiovisual=v.get('nombre', ''), audiovisual_id=vid)
        if v.get('disco_id') in albums:
            origin.update(disco=albums[v['disco_id']]['nombre'], disco_id=v['disco_id'])
        plans = {p.get('codigo'): p for p in v.get('planos', []) if isinstance(p, dict)}
        add(v.get('video'), origin, detalle='Video final' + (' · ' + v.get('plantilla', '') if v.get('plantilla') else ''), final=True)
        for cut in v.get('versiones', []):
            add(cut.get('ruta'), origin, detalle='Corte ' + str(cut.get('numero') or cut.get('tipo') or ''))
        for take in v.get('tomas', []):
            plan = plans.get(take.get('plano'), {})
            add(take.get('ruta'), origin, detalle=f"Toma {take.get('numero', '')} · {plan.get('seccion', '') or 'sin escena'}", plano=plan.get('tipo', ''),
                escena=plan.get('seccion', ''), toma=take.get('numero', ''))
        for ref in v.get('referencias', []):
            add(ref.get('ruta'), origin, detalle='Referencia')
        for profile, path in (v.get('entregas_rutas') or {}).items():
            add(path, origin, detalle='Entrega · ' + profile)
        add(v.get('proyecto_editor'), origin, kind='edicion', detalle='Proyecto de edición')
    # Presupuestos guardados como PDF en la biblioteca.
    for bid, b in doc_list(db, 'presupuesto').items():
        scope = b.get('alcance', {})
        album = albums.get(scope.get('disco_id', ''), {})
        origin = dict(song_origin(scope['cancion_id']) if scope.get('cancion_id') else dict(artista=album.get('artista') or artists.get(b.get('artista_id', ''), ''),
                      artista_id=album.get('artista_id') or b.get('artista_id', ''), disco=album.get('nombre', ''), disco_id=scope.get('disco_id', ''), cancion='', cancion_id=''),
                      presupuesto=b.get('titulo', ''), presupuesto_id=bid)
        for path in b.get('archivos', []):
            add(path, origin, detalle='Presupuesto N.° ' + str(b.get('numero', '')))
        # Comprobantes del seguimiento de pagos.
        for row in b.get('pagos_recibidos', []) + b.get('pagos_musicos', []):
            if isinstance(row, dict) and row.get('comprobante'):
                add(row['comprobante'], origin, detalle='Comprobante · ' + (row.get('nombre') or row.get('medio') or 'pago') + ' · ' + str(b.get('titulo', '')))
    # Fichas técnicas y curvas de los micrófonos propios.
    for key, mic in doc_list(db, 'microfono').items():
        for field, label in (('archivo', 'Ficha técnica'), ('curva', 'Curva de respuesta')):
            if mic.get(field):
                folder = Path(data_folder()) / 'Microfonos' if data_folder else None
                path = str(folder / Path(mic[field]).name) if folder else mic[field]
                add(path, dict(artista='', artista_id='', disco='', disco_id='', cancion='', cancion_id='', microfono=mic.get('modelo', key)), detalle=f"{label} · {mic.get('modelo', key)}")
    seen, out = set(), []
    for item in items:
        key = item['ruta'].casefold()
        if key in seen:
            continue
        seen.add(key)
        item['disponible'] = Path(item['ruta']).exists()
        out.append(item)
    return out


def register_mediateca(app, connect, data_folder=None):
    @app.get('/api/mediateca')
    def media_list():
        kind = request.args.get('tipo', '')
        if kind and kind not in KINDS:
            raise ValueError('Tipo de archivo inválido.')
        with connect() as db:
            items = collect(db, data_folder)
            hidden = {p.casefold() for p in doc_get(db, 'mediateca_ocultos', 'lista', {}).get('rutas', [])}
        # Los archivos perdidos que el usuario limpió de la vista no se muestran (si vuelven a aparecer, se ven de nuevo).
        items = [i for i in items if i['disponible'] or i['ruta'].casefold() not in hidden]
        counts = {k: sum(1 for i in items if i['tipo'] == k) for k in KINDS}
        if kind:
            items = [i for i in items if i['tipo'] == kind]
        for item in items:
            item['relacionados'] = related(item['ruta'])
        return jsonify(archivos=items, cantidades=counts)

    @app.post('/api/mediateca/perdidos/quitar')
    def media_hide_lost():
        """Limpia de la vista los archivos que ya no están donde se guardaron (no borra nada: solo deja de mostrarlos)."""
        paths = [str(p)[:1000] for p in (request.get_json() or {}).get('rutas', []) if isinstance(p, str)][:2000]
        with connect() as db:
            doc = doc_get(db, 'mediateca_ocultos', 'lista', {})
            current = list(doc.get('rutas', []))
            current += [p for p in paths if not Path(p).exists() and p not in current]
            doc_put(db, 'mediateca_ocultos', 'lista', dict(rutas=current[-5000:]))
        return jsonify(ok=True, ocultos=len(current))

    @app.post('/api/mediateca/abrir')
    def media_open():
        """Abre un archivo de la Mediateca (o su carpeta). Solo rutas que AudioTaller ya tiene registradas o sus relacionados."""
        from runtime_paths import open_path
        data = request.get_json() or {}
        path = str(data.get('ruta', ''))
        with connect() as db:
            known = {i['ruta'].casefold() for i in collect(db, data_folder)}
        allowed = path.casefold() in known or any(path.casefold() in (r.casefold() for r in related(k)) for k in known
                                                   if Path(k).parent == Path(path).parent)
        if not allowed:
            raise ValueError('Ese archivo no está en la Mediateca.')
        target = Path(path)
        if not target.exists():
            raise ValueError('No se encuentra el archivo. Revisá si la unidad externa está conectada o si se movió.')
        open_path(str(target.parent if data.get('carpeta') else target))
        return jsonify(ok=True)


def register_file_actions(app, connect):
    """Acciones del menú de clic derecho sobre un archivo de una canción."""
    @app.post('/api/archivos/<identity>/abrir')
    def file_open(identity):
        from runtime_paths import open_path
        from management import required_row
        what = (request.get_json() or {}).get('que', 'archivo')
        with connect() as db:
            row = dict(required_row(db, 'archivos', identity))
            origin = ''
            for event in db.execute("SELECT detalle FROM eventos WHERE referencia=? AND detalle LIKE '%ruta_origen%'", (identity,)):
                try:
                    origin = json.loads(event['detalle']).get('ruta_origen', '') or origin
                except (ValueError, AttributeError):
                    continue
        if what == 'original':
            path = Path(origin) if origin else Path(row['ruta'])   # vinculado: el original es la misma ruta
            if not path.exists():
                raise ValueError('No se encuentra el archivo original (se movió, se borró o la unidad no está conectada). La copia de AudioTaller sigue disponible.')
            open_path(str(path.parent))
            return jsonify(ok=True, ruta=str(path))
        path = Path(row['ruta'])
        if not path.exists():
            raise ValueError('No se encuentra el archivo. Revisá si la unidad externa está conectada o si se movió.')
        open_path(str(path.parent if what == 'carpeta' else path))
        return jsonify(ok=True, ruta=str(path), copia=row['modo'] == 'importado', original=origin)
