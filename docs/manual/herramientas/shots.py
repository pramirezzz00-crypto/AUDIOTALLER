"""Capturas del manual: recorre AudioTaller (biblioteca de demostración en :5050) con Edge y guarda JPG."""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

S = Path(sys.argv[1]); OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
ids = json.load(open(S / 'audios' / 'ids.json'))
sg, fl = ids['songs'], ids['files']
only = set(sys.argv[3:])

SHOTS = [
    ('inicio', "go('home')", None),
    ('producciones', "openArtistManager(true)", None),
    ('disco', f"openGlobalAlbum('{ids['album']}','{ids['artists']['rios']}')", None),
    ('cancion', f"openSong('{sg['Viento Norte']}')", None),
    ('cancion-etapa', f"openSong('{sg['Viento Norte']}').then(()=>{{selectStudio({{kind:'stage',id:'mastering'}});document.querySelector('[data-lane=mastering]').scrollIntoView({{block:'center'}})}})", None),
    ('cancion-ficha', f"openSong('{sg['Viento Norte']}').then(()=>songDataDialog('{sg['Viento Norte']}'))", None),
    ('catalogo', "cat.view='';openCatalog()", None),
    ('microfonos', "cat.view='mics';mlib.sel='AKG C414';openCatalog()", None),
    ('microfono-curva', "cat.view='mics';mlib.sel='AKG C414';openCatalog();setTimeout(()=>document.querySelectorAll('.ml-box')[1]?.scrollIntoView({block:'center'}),900)", None),
    ('playlist', "openPlaylists()", None),
    ('devoluciones', "openFeedbackPane()", None),
    ('artistas', "openArtistsPane()", None),
    ('formulario', f"openArtistsPane().then(()=>afOpenFor('{ids['artists']['mara']}')).then(()=>afFetch('demoform',true))", None),
    ('lanzamientos', "openLaunches()", None),
    ('presupuestos', "go('budgetsPane')", None),
    ('audiovisual', "openArtistManager(true);prod.media='audiovisual';renderGlobalProjects()", None),
    ('masters', "openArtistManager(true);prod.media='masters';renderGlobalProjects()", 'masters'),
    ('arreglos', "openArrangements()", None),
    ('composicion', "compGo('lyrics')", None),
    ('entidades', "go('entidades')", None),
    ('estudios', "openStudios()", None),
    ('plan', f"openRecordingPlan('{sg['Viento Norte']}')", None),
    ('plan-planta', f"openRecordingPlan('{sg['Viento Norte']}').then(()=>$('rpSvg').scrollIntoView({{block:'start'}}))", None),
    ('plan-conexiones', f"openRecordingPlan('{sg['Viento Norte']}').then(()=>document.querySelector('.rp-links').scrollIntoView({{block:'start'}}))", None),
    ('plugins', "plg.tab='mios';go('pluginsPane')", None),
    ('plugins-proceso', "plg.tab='proceso';prc.sel='compresion';prc.sub='optico';go('pluginsPane')", None),
    ('loudness', "go('loudnessPane')", 'loudness'),
    ('configuracion', "openConfig()", None),
    ('papelera', "go('trashPane')", None),
]

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge')
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    page.goto('http://127.0.0.1:5050/', wait_until='networkidle')
    page.evaluate("document.querySelector('#welcomeLater')?.click()")
    time.sleep(1.5)
    for name, js, extra in SHOTS:
        if only and name not in only:
            continue
        page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.scrollTo(0,0);document.querySelector('main')?.scrollTo?.(0,0)")
        try:
            page.evaluate(f"(async()=>{{ {js} }})()")
        except Exception as error:
            print('error', name, error)
        time.sleep(2.2)
        if extra == 'masters':
            page.evaluate(f"""(async()=>{{ await mcSearch('a'); await mcSearch('b');
                mcPickLibrary('a', '{fl['Viento Norte - master.wav']}'); mcPickLibrary('b', '{fl['Viento Norte - mezcla V2.wav']}'); await mcRun(); }})()""")
            time.sleep(3)
            page.evaluate("document.querySelector('.mc-report')?.scrollIntoView({block:'start'})")
            time.sleep(0.6)
        if extra == 'loudness':
            page.set_input_files('#lpFile', str(S / 'audios' / 'Viento Norte - master.wav'))
            time.sleep(6)
        page.screenshot(path=str(OUT / f'{name}.jpg'), type='jpeg', quality=82)
        print('ok', name)
    browser.close()
