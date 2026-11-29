"""Carga una biblioteca de demostración (datos ficticios) en el servidor del manual: http://127.0.0.1:5050."""
import json, math, random, struct, sys, urllib.request, uuid, wave
from pathlib import Path

BASE = 'http://127.0.0.1:5050'
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
random.seed(7)


def call(path, data=None, method=None):
    req = urllib.request.Request(BASE + path, method=method or ('POST' if data is not None else 'GET'),
                                 data=json.dumps(data).encode() if data is not None else None, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read() or b'{}')


def upload(path, file, field='file'):
    boundary = uuid.uuid4().hex
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode() \
        + file.read_bytes() + f'\r\n--{boundary}--\r\n'.encode()
    req = urllib.request.Request(BASE + path, data=body, method='POST', headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read() or b'{}')


def song_wav(name, seconds=14, rate=44100, root=220, level=0.35, drums=True, bright=1.0):
    """Un loop musical sencillo (acordes, bajo y golpes) para que las formas de onda se vean reales."""
    path = OUT / name
    chords = [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]]
    beat = 60 / 96
    frames = bytearray()
    for n in range(int(seconds * rate)):
        t = n / rate
        chord = chords[int(t / (beat * 4)) % 4]
        x = sum(math.sin(2 * math.pi * root * 2 ** (s / 12) * t) * (0.5 + 0.5 * bright * math.sin(2 * math.pi * 0.2 * t + s)) for s in chord) / 3
        x += 0.6 * math.sin(2 * math.pi * (root / 2) * 2 ** (chord[0] / 12) * t)
        if drums:
            pos = t % beat
            x += 0.9 * math.exp(-pos * 28) * math.sin(2 * math.pi * 55 * pos)
            if int(t / beat) % 2:
                x += 0.35 * math.exp(-pos * 40) * random.uniform(-1, 1)
        swell = 0.6 + 0.4 * math.sin(2 * math.pi * t / seconds * 2)
        v = max(-1, min(1, x * level * swell))
        for ch in (v, v * 0.92):
            i = int(ch * 8388607)
            frames += struct.pack('<i', i)[:3]
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(3); w.setframerate(rate); w.writeframes(bytes(frames))
    return path


call('/api/perfil', {'tipo': 'estudio', 'estudio': 'Estudio Bruma', 'nombre': 'Pedro', 'color': '#2FD8BF', 'productores': [{'nombre': 'Nahuel'}, {'nombre': 'Zharelly'}]})

luna = call('/api/artistas', {'nombre': 'Luna Austral', 'tipo': 'Solista'})['id']
rios = call('/api/artistas', {'nombre': 'Los Ríos del Sur', 'tipo': 'Banda'})['id']
mara = call('/api/artistas', {'nombre': 'Mara Quiroga', 'tipo': 'Solista'})['id']
call(f'/api/artistas-rediseno/{luna}', {'tipo_proyecto': 'Solista', 'relacion': 'Cliente', 'genero': 'Pop', 'localidad': 'Mar del Plata', 'provincia': 'Buenos Aires', 'pais': 'Argentina',
     'personas': [{'nombre': 'Luna Ferreyra', 'roles': ['Intérprete', 'Autora'], 'email': 'luna@ejemplo.com', 'instrumentos': 'Voz, guitarra'}],
     'contacto': {'nombre': 'Luna Ferreyra', 'email': 'luna@ejemplo.com', 'whatsapp': '2235550101'}})
call(f'/api/artistas-rediseno/{rios}', {'tipo_proyecto': 'Banda', 'relacion': 'Cliente', 'genero': 'Rock', 'localidad': 'Neuquén', 'provincia': 'Neuquén', 'pais': 'Argentina',
     'personas': [{'nombre': 'Federico Rojas', 'roles': ['Intérprete'], 'email': 'fede@ejemplo.com', 'instrumentos': 'Voz'},
                  {'nombre': 'Ana Paz', 'roles': ['Intérprete'], 'email': 'ana@ejemplo.com', 'instrumentos': 'Bajo'},
                  {'nombre': 'Tomás Gil', 'roles': ['Intérprete'], 'instrumentos': 'Batería'}],
     'contacto': {'nombre': 'Federico Rojas', 'email': 'fede@ejemplo.com', 'whatsapp': '2995550102'}})
call(f'/api/artistas-rediseno/{mara}', {'tipo_proyecto': 'Solista', 'relacion': 'Cliente', 'genero': 'Folklore', 'localidad': 'Salta', 'provincia': 'Salta', 'pais': 'Argentina',
     'personas': [{'nombre': 'Mara Quiroga', 'roles': ['Intérprete'], 'instrumentos': 'Voz, charango'}]})

album = call(f'/api/artistas/{rios}/discos', {'nombre': 'Viento Norte', 'tipo': 'EP'})['id']
songs = {}
for i, title in enumerate(['Viento Norte', 'Río Abajo', 'Brasas', 'La Última Luz'], 1):
    songs[title] = call(f'/api/artistas/{rios}/canciones', {'titulo': title, 'disco_id': album, 'pista': str(i)})['id']
songs['Mareas'] = call(f'/api/artistas/{luna}/canciones', {'titulo': 'Mareas'})['id']
songs['Lejos'] = call(f'/api/artistas/{luna}/canciones', {'titulo': 'Lejos'})['id']
songs['Zamba del Cerro'] = call(f'/api/artistas/{mara}/canciones', {'titulo': 'Zamba del Cerro'})['id']

# Audios por etapa: cada canción avanza distinto, como en un estudio real.
plan = {
    'Viento Norte': [('demo', 'Viento Norte - demo celular.wav', 196, 0.25, False), ('maqueta', 'Viento Norte - maqueta V2.wav', 196, 0.3, True),
                     ('grabacion', 'Viento Norte - voz toma 3.wav', 196, 0.3, False), ('mezcla', 'Viento Norte - mezcla V1.wav', 196, 0.35, True),
                     ('mezcla', 'Viento Norte - mezcla V2.wav', 196, 0.38, True), ('mastering', 'Viento Norte - master.wav', 196, 0.55, True)],
    'Río Abajo': [('maqueta', 'Río Abajo - maqueta.wav', 174, 0.3, True), ('mezcla', 'Río Abajo - mezcla V1.wav', 174, 0.36, True)],
    'Brasas': [('demo', 'Brasas - demo.wav', 233, 0.25, False), ('grabacion', 'Brasas - guitarras.wav', 233, 0.3, True)],
    'La Última Luz': [('demo', 'La Última Luz - demo.wav', 207, 0.25, False)],
    'Mareas': [('maqueta', 'Mareas - maqueta.wav', 262, 0.3, True), ('mezcla', 'Mareas - mezcla V3.wav', 262, 0.38, True), ('mastering', 'Mareas - master.wav', 262, 0.6, True)],
    'Lejos': [('mezcla', 'Lejos - mezcla V1.wav', 247, 0.35, True)],
    'Zamba del Cerro': [('grabacion', 'Zamba del Cerro - charango.wav', 294, 0.3, False)],
}
files = {}
for title, items in plan.items():
    for stage, name, root, level, drums in items:
        files[name] = upload(f'/api/produccion/{songs[title]}/archivos/{stage}', song_wav(name, root=root, level=level, drums=drums, bright=1.4 if stage == 'mastering' else 1))['id']

pl = call('/api/playlists', {'nombre': 'Viento Norte · escucha para la banda', 'notas': 'Versiones para aprobar antes del master.',
                             'archivos': [files['Viento Norte - mezcla V2.wav'], files['Río Abajo - mezcla V1.wav'], files['Viento Norte - master.wav']]})['id']
call('/api/playlists', {'nombre': 'Luna Austral · masters', 'notas': '', 'archivos': [files['Mareas - master.wav'], files['Lejos - mezcla V1.wav']]})
call('/api/presupuestos', {'titulo': 'Viento Norte'})
call('/api/estudios', {'nombre': 'Estudio Bruma', 'tipo': 'Estudio de grabación', 'provincia': 'Buenos Aires', 'localidad': 'Mar del Plata', 'cabinas': 2, 'entradas': 32,
                      'mezclas_auriculares': 4, 'frecuencia_max': 96000, 'salas': [{'nombre': 'Sala A', 'tipo': 'Toma', 'm2': 40}, {'nombre': 'Control', 'tipo': 'Control', 'm2': 22}],
                      'microfonos': [{'modelo': 'SHURE SM57', 'cantidad': 4}, {'modelo': 'AKG C414', 'cantidad': 2}, {'modelo': 'NEUMANN U87', 'cantidad': 1}, {'modelo': 'AKG D112', 'cantidad': 1}],
                      'instrumentos': ['Batería', 'Piano de cola'], 'consola': 'Midas M32', 'daw': 'Cubase Pro', 'favorito': True})
call('/api/estudios', {'nombre': 'La Cúpula', 'tipo': 'Estudio de grabación', 'provincia': 'Neuquén', 'localidad': 'Neuquén', 'cabinas': 1, 'entradas': 16, 'mezclas_auriculares': 2,
                      'frecuencia_max': 48000, 'microfonos': [{'modelo': 'SHURE SM57', 'cantidad': 3}], 'daw': 'REAPER'})

# Plan de grabación de «Viento Norte»: batería, voz, bajo por DI, teclados en estéreo y guitarra acústica en XY.
R = lambda: uuid.uuid4().hex[:10]
sala, control = R(), R()
consola, pc, pb, hp1, hp2 = R(), R(), R(), R(), R()
mix1, mix2 = R(), R()
g1, g2, d1 = R(), R(), R()
fuentes = [
    dict(id=R(), grupo=g1, canal=1, fuente='Batería', etiqueta='OH', tecnica='glyn_johns', mic='AKG C414', tipo='Condensador', phantom=True, sala=sala, x=170, y=120, ang=180),
    dict(id=R(), grupo=g1, canal=2, fuente='Batería', etiqueta='Lat', tecnica='glyn_johns', mic='AKG C414', tipo='Condensador', phantom=True, sala=sala, x=235, y=165, ang=-80),
    dict(id=R(), canal=3, fuente='Bombo', tecnica='puntual', mic='AKG D112', tipo='Dinámico', sala=sala, x=175, y=170, ang=0),
    dict(id=R(), canal=4, fuente='Voz', tecnica='puntual', mic='NEUMANN U87', tipo='Condensador', phantom=True, sala=sala, x=470, y=150, ang=180),
    dict(id=R(), grupo=d1, canal=5, fuente='Teclados', etiqueta='L', tecnica='di_estereo', tipo='DI', sala=sala, x=690, y=125, ang=0),
    dict(id=R(), grupo=d1, canal=6, fuente='Teclados', etiqueta='R', tecnica='di_estereo', tipo='DI', sala=sala, x=700, y=125, ang=0),
    dict(id=R(), canal=7, fuente='Bajo', tecnica='di', tipo='DI', sala=sala, x=330, y=250, ang=0),
    dict(id=R(), grupo=g2, canal=8, fuente='Guitarra acústica', etiqueta='L', tecnica='xy', mic='RODE NT5', tipo='Condensador', phantom=True, sala=sala, x=600, y=235, ang=-45),
    dict(id=R(), grupo=g2, canal=9, fuente='Guitarra acústica', etiqueta='R', tecnica='xy', mic='RODE NT5', tipo='Condensador', phantom=True, sala=sala, x=600, y=235, ang=45),
]
call(f"/api/plan-grabacion/{songs['Viento Norte']}", dict(
    titulo='Viento Norte', fecha='2026-12-12', estudio='Estudio Bruma', frecuencia=48000, bits=24, modo='simultanea', tempo=96,
    notas='Llevar cuerdas de repuesto para la acústica. Las mezclas de auriculares se regulan desde los envíos del DAW.',
    salas=[dict(id=sala, nombre='Sala A', tipo='Sala', x=20, y=20, w=960, h=320, color='#D9A0C0'),
           dict(id=control, nombre='Control Room', tipo='Control', x=20, y=360, w=960, h=240, color='#5AA7FF')],
    equipos=[dict(id=R(), tipo='tarima', x=190, y=150, sala=sala, w=230, h=170), dict(id=R(), tipo='bateria', x=190, y=150, sala=sala),
             dict(id=R(), tipo='cantante', x=470, y=180, sala=sala), dict(id=R(), tipo='tecladista', x=700, y=165, sala=sala),
             dict(id=R(), tipo='bajista', x=330, y=290, sala=sala, rot=-20), dict(id=R(), tipo='amp_bajo', x=380, y=300, sala=sala),
             dict(id=R(), tipo='guitarrista', x=600, y=275, sala=sala),
             dict(id=pb, tipo='patchbay', nombre='Patchbay Sala A', x=860, y=300, sala=sala),
             dict(id=consola, tipo='consola', nombre='Consola', x=400, y=500, sala=control), dict(id=pc, tipo='pc', nombre='Computadora / DAW', x=700, y=500, sala=control),
             dict(id=hp1, tipo='auriculares', nombre='Auriculares batería', x=120, y=280, sala=sala, mezcla=mix1, salida='Bus 3 y 4'),
             dict(id=hp2, tipo='auriculares', nombre='Auriculares voz', x=520, y=280, sala=sala, mezcla=mix2, salida='Bus 5 y 6')],
    fuentes=fuentes,
    mezclas=[dict(id=mix1, nombre='Baterista', salida='Bus 3 y 4', envios=['click', fuentes[3]['id'], fuentes[6]['id']]),
             dict(id=mix2, nombre='Cantante', salida='Bus 5 y 6', envios=['click', fuentes[3]['id'], fuentes[4]['id'], fuentes[5]['id']])],
    pistas_extra=[dict(nombre='Click', salida='Control Room'), dict(nombre='Voz guía', salida='Control Room')],
    conexiones=[dict(id=R(), desde=consola, hasta=hp2, tipo='Auriculares', punto='Bus 5 y 6')]))

call('/api/microfonos', {'modelo': 'AKG C414', 'tipo': 'Condensador', 'patron': 'Multipatrón', 'phantom': True, 'caracteristicas': 'voces, acústicas, overheads, versátil',
                         'puntos': '20:-6, 40:-2, 100:0, 1k:0, 3k:+1, 6k:+3, 10k:+2, 15k:-1, 20k:-6', 'ficha_url': 'https://www.akg.com'})
call('/api/microfonos', {'modelo': 'ROYER R-121', 'tipo': 'Cinta', 'patron': 'Figura 8', 'phantom': False, 'caracteristicas': 'guitarras eléctricas, metales, oscuro'})
json.dump(dict(songs=songs, files=files, playlist=pl, album=album, artists=dict(luna=luna, rios=rios, mara=mara)), open(OUT / 'ids.json', 'w'))
print('ok', len(files), 'audios')
