"""Actualizaciones automáticas desde GitHub Releases.

AudioTaller consulta la última versión publicada en el repositorio (sin mandar datos del usuario: solo un GET
anónimo), descarga el instalador de su sistema, comprueba el tamaño y la suma SHA-256 publicada y lo ejecuta.

Los datos del usuario no se tocan: la biblioteca y la base viven en la carpeta de datos (LOCALAPPDATA o
~/Library/Application Support), separada del programa. El instalador de Windows es por usuario y reemplaza solo
el programa; en Mac se reemplaza el paquete AudioTaller.app.
"""
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from flask import jsonify, request

from version import CHANNEL, VERSION

REPO = 'pramirezzz00-crypto/AUDIOTALLER'
API = f'https://api.github.com/repos/{REPO}/releases?per_page=15'
ALLOWED_HOSTS = {'api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'github-releases.githubusercontent.com'}
REPORT_EMAIL = 'pedroagustinramirezz@gmail.com'
DEV_CONTACT = 'noahbprod.contacto@gmail.com'   # contacto de desarrollo: va en copia de los reportes
CHECK_EVERY = 6 * 3600


def parse_version(text):
    """«v0.3.1», «0.3.1-beta», «0.4» → (0, 3, 1). Sin números → None."""
    found = re.match(r'^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?', str(text or ''))
    return tuple(int(x or 0) for x in found.groups()) if found else None


def platform_key():
    if sys.platform == 'win32':
        return 'windows'
    if sys.platform == 'darwin':
        return 'macos-arm64' if platform.machine().lower() in ('arm64', 'aarch64') else 'macos-x86_64'
    return 'otro'


def pick_asset(assets, key):
    """El instalador de este sistema dentro de la versión publicada."""
    for asset in assets:
        name = asset.get('name', '')
        if key == 'windows' and re.search(r'setup.*x64.*\.exe$', name, re.I):
            return asset
        if key.startswith('macos') and name.lower().endswith('.dmg') and key.split('-', 1)[1] in name:
            return asset
    return None


def expected_hash(assets, asset, fetch):
    """La suma SHA-256 publicada junto al instalador («archivo.sha256» o «SHA256SUMS.txt»)."""
    sums = [a for a in assets if a.get('name') == asset['name'] + '.sha256'] + [a for a in assets if a.get('name', '').startswith('SHA256SUMS')]
    for candidate in sums:
        text = fetch(candidate['browser_download_url']).decode('utf-8', 'replace')
        for line in text.splitlines():
            parts = line.split()
            if parts and re.fullmatch(r'[0-9a-fA-F]{64}', parts[0]) and (len(parts) == 1 or parts[-1].lstrip('*./') == asset['name']):
                return parts[0].lower()
    return ''


def _get(url, timeout=12):
    if urlparse(url).hostname not in ALLOWED_HOSTS:
        raise ValueError('Dirección de descarga no permitida.')
    req = urllib.request.Request(url, headers={'User-Agent': 'AudioTaller-actualizador', 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        if urlparse(response.geturl()).hostname not in ALLOWED_HOSTS:
            raise ValueError('La descarga fue redirigida a un sitio no permitido.')
        return response.read()


def latest_release(fetch=None):
    """La versión más nueva publicada para este canal (beta incluye prelanzamientos)."""
    releases = json.loads((fetch or _get)(API).decode('utf-8'))
    best = None
    for release in releases if isinstance(releases, list) else []:
        if release.get('draft') or (release.get('prerelease') and CHANNEL != 'beta'):
            continue
        number = parse_version(release.get('tag_name'))
        if number and (not best or number > best[0]):
            best = (number, release)
    return best


def check(fetch=None):
    current = parse_version(VERSION)
    found = latest_release(fetch)
    result = dict(actual=VERSION, canal=CHANNEL, sistema=platform_key(), hay_nueva=False, correo=REPORT_EMAIL, revisado=time.time())
    if not found:
        return result
    number, release = found
    asset = pick_asset(release.get('assets') or [], platform_key())
    result.update(nueva='.'.join(map(str, number)), etiqueta=release.get('tag_name', ''), notas=(release.get('body') or '')[:4000],
                  pagina=release.get('html_url', ''), publicada=release.get('published_at', ''),
                  hay_nueva=number > current, instalador=asset['name'] if asset else '', tamano=asset.get('size', 0) if asset else 0)
    return result


def register_updater(app, connect, data_folder):
    state = dict(info=None, job=None)
    lock = threading.Lock()

    def prefs():
        from redesign import doc_get
        with connect() as db:
            return dict(dict(auto=True), **(doc_get(db, 'preferencias', 'actualizaciones') or {}))

    @app.get('/api/actualizaciones')
    def updates_info():
        forced, auto = request.args.get('forzar') == '1', prefs()['auto']
        info = state['info']
        if not forced and not auto and not info:   # desactivado: no se consulta Internet hasta que lo pida el usuario
            return jsonify(actual=VERSION, canal=CHANNEL, hay_nueva=False, correo=REPORT_EMAIL, auto=False, trabajo=state['job'])
        if forced or not info or time.time() - info.get('revisado', 0) > CHECK_EVERY:
            try:
                info = state['info'] = check()
            except Exception as error:   # sin Internet o GitHub no responde: no es un error de la app
                app.logger.info('No se pudieron buscar actualizaciones: %s', error)
                return jsonify(actual=VERSION, canal=CHANNEL, hay_nueva=False, sin_conexion=True, correo=REPORT_EMAIL, auto=prefs()['auto'])
        return jsonify(dict(info, auto=prefs()['auto'], trabajo=state['job']))

    @app.post('/api/actualizaciones/preferencias')
    def updates_prefs():
        from redesign import doc_put
        auto = (request.get_json() or {}).get('auto') is not False
        with connect() as db:
            doc_put(db, 'preferencias', 'actualizaciones', dict(auto=auto))
        return jsonify(auto=auto)

    @app.post('/api/actualizaciones/descargar')
    def updates_download():
        if not lock.acquire(blocking=False):
            raise ValueError('Ya se está descargando la actualización.')
        job = state['job'] = dict(estado='descargando', progreso=0, mensaje='Buscando la versión nueva…')

        def worker():
            try:
                found = latest_release()
                if not found or found[0] <= parse_version(VERSION):
                    raise ValueError('Ya tenés la última versión.')
                assets = found[1].get('assets') or []
                asset = pick_asset(assets, platform_key())
                if not asset:
                    raise ValueError('Esta versión todavía no tiene instalador para tu sistema. Probá más tarde.')
                digest = expected_hash(assets, asset, _get)
                folder = Path(data_folder()) / 'Actualizaciones'
                folder.mkdir(parents=True, exist_ok=True)
                target, partial = folder / asset['name'], folder / (asset['name'] + '.part')
                job['mensaje'] = 'Descargando ' + asset['name'] + '…'
                url = asset['browser_download_url']
                if urlparse(url).hostname not in ALLOWED_HOSTS:
                    raise ValueError('Dirección de descarga no permitida.')
                req = urllib.request.Request(url, headers={'User-Agent': 'AudioTaller-actualizador'})
                sha, done, total = hashlib.sha256(), 0, int(asset.get('size') or 0)
                with urllib.request.urlopen(req, timeout=30) as response, partial.open('wb') as out:
                    if urlparse(response.geturl()).hostname not in ALLOWED_HOSTS:
                        raise ValueError('La descarga fue redirigida a un sitio no permitido.')
                    while chunk := response.read(1 << 20):
                        out.write(chunk); sha.update(chunk); done += len(chunk)
                        job['progreso'] = round(done / total * 100) if total else 0
                if total and done != total:
                    raise ValueError('La descarga quedó incompleta. Probá de nuevo.')
                if digest and sha.hexdigest() != digest:
                    raise ValueError('El instalador descargado no coincide con el publicado (SHA-256). No se instaló nada.')
                partial.replace(target)
                job.update(estado='listo', progreso=100, archivo=str(target), verificado=bool(digest), version='.'.join(map(str, found[0])),
                           mensaje='Listo para instalar.')
            except Exception as error:
                job.update(estado='error', mensaje=str(error) if isinstance(error, ValueError) else 'No se pudo descargar la actualización. Revisá la conexión y probá de nuevo.')
                app.logger.warning('Actualización: %s', error)
            finally:
                lock.release()
        threading.Thread(target=worker, daemon=True).start()
        return jsonify(job), 202

    @app.get('/api/actualizaciones/estado')
    def updates_state():
        return jsonify(state['job'] or dict(estado='nada'))

    @app.post('/api/actualizaciones/instalar')
    def updates_install():
        job = state['job']
        if not job or job.get('estado') != 'listo':
            raise ValueError('Primero descargá la actualización.')
        installer = Path(job['archivo'])
        if not installer.is_file():
            raise ValueError('No encuentro el instalador descargado. Descargalo de nuevo.')
        frozen = bool(getattr(sys, 'frozen', False))
        if sys.platform == 'win32':
            # Instalación silenciosa por usuario: reemplaza el programa, no la carpeta de datos, y vuelve a abrir AudioTaller.
            flags = getattr(subprocess, 'DETACHED_PROCESS', 0) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0)
            subprocess.Popen([str(installer), '/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/MERGETASKS=!youlean'], creationflags=flags, close_fds=True)
            message = 'Instalando la versión nueva. AudioTaller se va a cerrar y abrir solo en unos segundos.'
        elif sys.platform == 'darwin':
            message = install_mac(installer, frozen)
        else:
            raise ValueError('Las actualizaciones automáticas funcionan en Windows y Mac.')
        if frozen:
            threading.Timer(2.5, lambda: os._exit(0)).start()   # el instalador necesita la app cerrada
        return jsonify(ok=True, mensaje=message, cierra=frozen)

    @app.get('/api/reportar-problema')
    def report_problem():
        """Datos técnicos para el correo de reporte (sin rutas, nombres ni datos de la biblioteca)."""
        return jsonify(correo=REPORT_EMAIL, copia=DEV_CONTACT, version=VERSION + ' ' + CHANNEL, sistema=f'{platform.system()} {platform.release()} ({platform.machine()})',
                       python=platform.python_version())


def install_mac(dmg, frozen):
    """Monta el .dmg, reemplaza AudioTaller.app y vuelve a abrir la app. Si algo no se puede, abre el .dmg para hacerlo a mano."""
    bundle = Path(sys.executable).resolve().parents[2] if frozen else None
    if not bundle or bundle.suffix != '.app' or not os.access(bundle.parent, os.W_OK):
        subprocess.Popen(['open', str(dmg)])
        return 'Se abrió el instalador: arrastrá AudioTaller a Aplicaciones y reemplazá la versión anterior. Tus datos no se tocan.'
    mount = Path(tempfile.mkdtemp(prefix='audiotaller-'))
    try:
        subprocess.run(['hdiutil', 'attach', '-nobrowse', '-readonly', '-mountpoint', str(mount), str(dmg)], check=True, timeout=120, capture_output=True)
        source = next(mount.glob('*.app'))
        fresh = bundle.with_name(bundle.name + '.nuevo')
        if fresh.exists():
            shutil.rmtree(fresh)
        subprocess.run(['ditto', str(source), str(fresh)], check=True, timeout=600)
    except Exception:
        subprocess.Popen(['open', str(dmg)])
        return 'No pude reemplazar la app sola: se abrió el instalador para que la arrastres a Aplicaciones. Tus datos no se tocan.'
    finally:
        subprocess.run(['hdiutil', 'detach', str(mount), '-quiet'], timeout=60, capture_output=True)
    # Cuando esta app termina, se cambia el paquete viejo por el nuevo y se vuelve a abrir.
    old = bundle.with_name(bundle.name + '.anterior')
    # Si el cambio falla, se vuelve a poner el paquete anterior: nunca queda sin app.
    script = (f'while kill -0 {os.getpid()} 2>/dev/null; do sleep 0.5; done; rm -rf "{old}"; '
              f'mv "{bundle}" "{old}" && (mv "{fresh}" "{bundle}" || mv "{old}" "{bundle}"); rm -rf "{old}" "{fresh}"; open "{bundle}"')
    subprocess.Popen(['/bin/sh', '-c', script], start_new_session=True)
    return 'Instalando la versión nueva. AudioTaller se va a cerrar y abrir solo en unos segundos.'
