"""Actualizaciones: elegir la versión y el instalador correctos y negarse a instalar algo que no coincide. GitHub simulado."""
import hashlib
import io
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import updater

BLOB = b'instalador de prueba'
GOOD = hashlib.sha256(BLOB).hexdigest()


def release(tag, assets, prerelease=True, draft=False):
    return dict(tag_name=tag, prerelease=prerelease, draft=draft, html_url=f'https://github.com/{updater.REPO}/releases/tag/{tag}', body='Novedades', assets=assets)


def asset(name, size=len(BLOB)):
    return dict(name=name, size=size, browser_download_url=f'https://github.com/{updater.REPO}/releases/download/x/{name}')


class Response(io.BytesIO):
    def __init__(self, data, url='https://objects.githubusercontent.com/archivo'):
        super().__init__(data); self.url = url
    def geturl(self):
        return self.url
    def __enter__(self):
        return self
    def __exit__(self, *exc):
        self.close()


class UpdaterTest(unittest.TestCase):
    def test_versiones_y_canal(self):
        self.assertEqual(updater.parse_version('v0.3.10-beta'), (0, 3, 10))
        self.assertGreater(updater.parse_version('v0.10.0'), updater.parse_version('0.9.9'))
        self.assertIsNone(updater.parse_version('ultima'))
        data = [release('v9.0.0', [], draft=True), release('v0.4.1', [asset('AudioTaller-0.4.1-beta-Setup-x64.exe')]), release('v0.4.0', [])]
        fetch = lambda url: json.dumps(data).encode()
        best = updater.latest_release(fetch)
        self.assertEqual(best[0], (0, 4, 1))   # el borrador no cuenta
        with patch.object(updater, 'VERSION', '0.4.0'), patch.object(updater, 'platform_key', return_value='windows'):
            info = updater.check(fetch)
        self.assertTrue(info['hay_nueva']); self.assertEqual(info['instalador'], 'AudioTaller-0.4.1-beta-Setup-x64.exe')
        self.assertEqual(info['correo'], 'pedroagustinramirezz@gmail.com')
        with patch.object(updater, 'VERSION', '0.4.1'), patch.object(updater, 'platform_key', return_value='windows'):
            self.assertFalse(updater.check(fetch)['hay_nueva'])

    def test_instalador_de_cada_sistema_y_suma(self):
        files = [asset('AudioTaller-0.4.0-beta-macos-arm64.dmg'), asset('AudioTaller-0.4.0-beta-macos-x86_64.dmg'),
                 asset('AudioTaller-0.4.0-beta-Setup-x64.exe'), asset('SHA256SUMS-windows.txt')]
        self.assertEqual(updater.pick_asset(files, 'macos-arm64')['name'], 'AudioTaller-0.4.0-beta-macos-arm64.dmg')
        self.assertEqual(updater.pick_asset(files, 'macos-x86_64')['name'], 'AudioTaller-0.4.0-beta-macos-x86_64.dmg')
        self.assertEqual(updater.pick_asset(files, 'windows')['name'], 'AudioTaller-0.4.0-beta-Setup-x64.exe')
        sums = f'{GOOD}  AudioTaller-0.4.0-beta-Setup-x64.exe\n'.encode()
        self.assertEqual(updater.expected_hash(files, files[2], lambda url: sums), GOOD)

    def test_solo_descarga_de_github(self):
        with self.assertRaises(ValueError):
            updater._get('https://sitio-raro.example.com/instalador.exe')

    def test_descarga_verifica_y_rechaza_si_no_coincide(self):
        tmp = tempfile.TemporaryDirectory(dir=Path(__file__).parent); self.addCleanup(tmp.cleanup)
        app.DB = Path(tmp.name) / 'db.sqlite3'; app.LIBRARY = Path(tmp.name) / 'Artistas'
        client = app.app.test_client()
        files = [asset('AudioTaller-0.9.0-beta-Setup-x64.exe'), asset('SHA256SUMS-windows.txt')]
        data = [release('v0.9.0', files)]

        def run(sums):
            def fetch(url, timeout=12):
                return sums if 'SHA256SUMS' in url else json.dumps(data).encode()
            with patch.object(updater, '_get', side_effect=fetch), patch.object(updater, 'platform_key', return_value='windows'), \
                 patch('updater.urllib.request.urlopen', side_effect=lambda req, timeout=30: Response(BLOB)):
                # Cada prueba usa su propio app: se llama al trabajo directamente a través de la ruta.
                self.assertEqual(client.post('/api/actualizaciones/descargar', json={}).status_code, 202)
                for _ in range(100):
                    job = client.get('/api/actualizaciones/estado').json
                    if job['estado'] != 'descargando':
                        return job
                    time.sleep(0.02)
            self.fail('La descarga no terminó')

        bad = run(f'{"0" * 64}  AudioTaller-0.9.0-beta-Setup-x64.exe'.encode())
        self.assertEqual(bad['estado'], 'error'); self.assertIn('SHA-256', bad['mensaje'])
        self.assertEqual(client.post('/api/actualizaciones/instalar', json={}).status_code, 400)   # no se instala lo que no coincide
        good = run(f'{GOOD}  AudioTaller-0.9.0-beta-Setup-x64.exe'.encode())
        self.assertEqual(good['estado'], 'listo'); self.assertTrue(good['verificado'])
        self.assertEqual(Path(good['archivo']).read_bytes(), BLOB)
        self.assertTrue(str(Path(good['archivo'])).startswith(tmp.name))   # en la carpeta de datos, no en la biblioteca real

    def test_reporte_sin_datos_personales(self):
        data = app.app.test_client().get('/api/reportar-problema').json
        self.assertEqual(data['correo'], 'pedroagustinramirezz@gmail.com')
        self.assertEqual(set(data), {'correo', 'copia', 'version', 'sistema', 'python'})


if __name__ == '__main__':
    unittest.main()
