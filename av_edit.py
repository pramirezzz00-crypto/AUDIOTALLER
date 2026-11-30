"""Guion y decupage del audiovisual: la letra del tema por sección y el proyecto de edición armado por escenas.

Cada sección del Mapa de la canción es una escena: tiene su fragmento de letra, el guion (qué pasa en imagen) y los
planos del shot list. Para cada plano se usa la toma elegida (★ seleccionada; si no, la «B buena» con archivo).
El montaje se exporta como XML (Final Cut 7 / xmeml), que importan Premiere Pro y DaVinci Resolve con los archivos ya
vinculados, y como EDL (CMX 3600) de respaldo. Los archivos de rodaje no se mueven ni se copian: solo se referencian.
"""
import re
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape

from flask import Response, jsonify, request

from redesign import doc_get

FPS = (24, 25, 30, 50, 60)
DEFAULT_SECONDS = 8   # duración de una sección sin tiempos cargados


def clock(value):
    """«1:05», «0:12.5» o «65» → segundos (None si no se entiende)."""
    text = str(value or '').strip().replace(',', '.')
    match = re.fullmatch(r'(?:(\d+):)?(\d+(?:\.\d+)?)', text)
    if not match:
        return None
    return int(match.group(1) or 0) * 60 + float(match.group(2))


def pick_take(takes, code):
    """La toma que entra al montaje: ★ seleccionada, si no la buena, si no cualquiera con archivo."""
    own = [t for t in takes if t.get('plano') == code and str(t.get('ruta', '')).strip()]
    for word in ('seleccionada', 'buena'):
        for take in own:
            if word in str(take.get('calificacion', '')).lower():
                return take
    return own[0] if own else None


def scenes(doc):
    """Escenas ordenadas: cada sección con su tramo en segundos, guion y planos con la toma elegida."""
    out, cursor = [], 0.0
    for index, sec in enumerate(doc.get('secciones', []) or []):
        start, end = clock(sec.get('inicio')), clock(sec.get('fin'))
        if start is None or end is None or end <= start:
            start, end = cursor, cursor + DEFAULT_SECONDS
        shots = sorted((p for p in doc.get('planos', []) or [] if p.get('seccion') == sec.get('nombre')), key=lambda p: str(p.get('codigo', '')))
        out.append(dict(numero=index + 1, nombre=sec.get('nombre') or f'Escena {index + 1}', inicio=start, fin=end,
                        letra=sec.get('letra', ''), guion=sec.get('guion', ''),
                        planos=[dict(p, toma=pick_take(doc.get('tomas', []) or [], p.get('codigo'))) for p in shots]))
        cursor = end
    out.sort(key=lambda s: s['inicio'])
    for number, scene in enumerate(out, 1):
        scene['numero'] = number
    return out


def timeline(doc, fps):
    """Clips del montaje (en cuadros): el tramo de cada escena se reparte en partes iguales entre sus planos."""
    clips, markers = [], []
    for scene in scenes(doc):
        a, b = round(scene['inicio'] * fps), round(scene['fin'] * fps)
        markers.append(dict(frame=a, name=f"{scene['numero']}. {scene['nombre']}", note=scene['guion'] or scene['letra']))
        shots = scene['planos']
        if not shots:
            continue
        step = (b - a) / len(shots)
        for k, shot in enumerate(shots):
            start, end = a + round(step * k), a + round(step * (k + 1))
            take = shot['toma']
            if not take or end <= start:
                continue
            path = str(take['ruta'])
            clips.append(dict(start=start, end=end, path=path, name=Path(path.replace('\\', '/')).name,
                              label=f"{shot.get('codigo', '')} · {scene['nombre']} · {shot.get('descripcion', '')}".strip(' ·'),
                              take=str(take.get('numero', ''))))
    return clips, markers


def file_url(path):
    clean = str(path).replace('\\', '/')
    if re.match(r'^[A-Za-z]:/', clean):
        clean = '/' + clean
    return 'file://localhost' + quote(clean, safe='/:')


def xmeml(doc, fps, title):
    """Secuencia XML de Final Cut 7 (xmeml v5): Premiere Pro y DaVinci Resolve la importan y vinculan los archivos."""
    clips, markers = timeline(doc, fps)
    total = max([c['end'] for c in clips] + [m['frame'] for m in markers] + [fps])
    rate = f'<rate><timebase>{fps}</timebase><ntsc>FALSE</ntsc></rate>'
    files, items = {}, []
    for n, clip in enumerate(clips, 1):
        length = clip['end'] - clip['start']
        if clip['path'] not in files:
            files[clip['path']] = f'file-{len(files) + 1}'
            file_xml = (f'<file id="{files[clip["path"]]}"><name>{escape(clip["name"])}</name><pathurl>{escape(file_url(clip["path"]))}</pathurl>{rate}'
                        '<media><video><samplecharacteristics><width>1920</width><height>1080</height></samplecharacteristics></video></media></file>')
        else:
            file_xml = f'<file id="{files[clip["path"]]}"/>'
        items.append(f'<clipitem id="clip-{n}"><name>{escape(clip["label"] or clip["name"])}</name><duration>{length}</duration>{rate}'
                     f'<start>{clip["start"]}</start><end>{clip["end"]}</end><in>0</in><out>{length}</out>{file_xml}</clipitem>')
    marks = ''.join(f'<marker><name>{escape(m["name"])}</name><comment>{escape(m["note"][:500])}</comment><in>{m["frame"]}</in><out>-1</out></marker>' for m in markers)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence id="sequence-1">'
            f'<name>{escape(title)}</name><duration>{total}</duration>{rate}<timecode>{rate}<string>01:00:00:00</string><frame>{fps * 3600}</frame><displayformat>NDF</displayformat></timecode>'
            f'{marks}<media><video><format><samplecharacteristics>{rate}<width>1920</width><height>1080</height></samplecharacteristics></format>'
            f'<track>{"".join(items)}</track></video><audio><track></track></audio></media></sequence></xmeml>\n')


def tc(frame, fps, hour=1):
    frame += fps * 3600 * hour   # la secuencia arranca en 01:00:00:00; el origen de cada toma, en 00:00:00:00
    return f'{frame // (fps * 3600):02d}:{frame // (fps * 60) % 60:02d}:{frame // fps % 60:02d}:{frame % fps:02d}'


def edl(doc, fps, title):
    """EDL CMX 3600 con el nombre del archivo de cada toma (para relinkear) y una marca por escena."""
    clips, markers = timeline(doc, fps)
    safe = re.sub(r'[^A-Za-z0-9 _-]', '', title)[:60] or 'Audiovisual'
    lines = [f'TITLE: {safe}', 'FCM: NON-DROP FRAME', '']
    for n, clip in enumerate(clips, 1):
        length = clip['end'] - clip['start']
        reel = re.sub(r'[^A-Za-z0-9_]', '', Path(clip['name']).stem)[:8] or 'AX'
        lines += [f'{n:03d}  {reel:<8} V     C        {tc(0, fps, 0)} {tc(length, fps, 0)} {tc(clip["start"], fps)} {tc(clip["end"], fps)}',
                  f'* FROM CLIP NAME: {clip["name"]}', f'* COMMENT: {clip["label"].replace("·", "-")}', '']
    for m in markers:
        lines.append(f'* ESCENA {tc(m["frame"], fps)} {m["name"]}')
    return '\r\n'.join(lines) + '\r\n'


def lyric_blocks(db, song_id):
    """Secciones de la letra de la canción vinculada (Composición) con su nombre y sus líneas."""
    from redesign_comp import section_names
    doc = doc_get(db, 'letra', song_id, {})
    blocks = doc.get('secciones', []) if isinstance(doc, dict) else []
    return [dict(nombre=name, lineas=[str(x) for x in b.get('lineas', [])]) for b, name in zip(blocks, section_names(doc))]


def register_av_edit(app, connect):
    @app.get('/api/audiovisual/<vid>/letra')
    def av_lyrics(vid):
        with connect() as db:
            doc = doc_get(db, 'audiovisual', vid, None)
            if doc is None:
                raise ValueError('Audiovisual inexistente.')
            songs = doc.get('canciones', []) or []
            blocks = lyric_blocks(db, songs[0]) if songs else []
        if not songs:
            raise ValueError('Vinculá una canción al audiovisual para traer su letra.')
        if not blocks:
            raise ValueError('La canción todavía no tiene letra cargada en Composición.')
        return jsonify(secciones=blocks)

    @app.get('/api/audiovisual/<vid>/escenas')
    def av_scenes(vid):
        with connect() as db:
            doc = doc_get(db, 'audiovisual', vid, None)
        if doc is None:
            raise ValueError('Audiovisual inexistente.')
        return jsonify(escenas=[dict(s, planos=[dict(codigo=p.get('codigo', ''), descripcion=p.get('descripcion', ''), tipo=p.get('tipo', ''),
                                                       toma=(p['toma'] or {}).get('numero', ''), archivo=Path(str((p['toma'] or {}).get('ruta', '')).replace('\\', '/')).name)
                                                  for p in s['planos']]) for s in scenes(doc)])

    @app.route('/api/audiovisual/<vid>/montaje.<fmt>', methods=['GET', 'HEAD'])
    def av_cut(vid, fmt):
        if fmt not in ('xml', 'edl'):
            raise ValueError('Formato inexistente.')
        fps = int(request.args.get('fps', 25)) if str(request.args.get('fps', '25')).isdigit() else 25
        fps = fps if fps in FPS else 25
        with connect() as db:
            doc = doc_get(db, 'audiovisual', vid, None)
        if doc is None:
            raise ValueError('Audiovisual inexistente.')
        if not timeline(doc, fps)[0]:
            raise ValueError('Todavía no hay planos con una toma vinculada: en Rodaje, vinculá el archivo de cada toma y calificala.')
        title = str(doc.get('nombre') or 'Audiovisual')
        body = xmeml(doc, fps, title) if fmt == 'xml' else edl(doc, fps, title)
        name = re.sub(r'[\\/:*?"<>|]+', '-', title).strip() + (' - montaje por escenas.xml' if fmt == 'xml' else ' - montaje.edl')
        return Response(body.encode('utf-8'), mimetype='application/xml' if fmt == 'xml' else 'text/plain',
                        headers={'Content-Disposition': "attachment; filename*=UTF-8''" + quote(name)})
