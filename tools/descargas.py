"""Cuántas veces se descargó cada instalador de AudioTaller (datos públicos de GitHub Releases).

Uso:  python tools/descargas.py

No necesita cuenta ni clave. La app no manda datos de uso: este conteo sale de GitHub, que suma una descarga
cada vez que alguien baja un instalador desde la página o desde un QR, y también cada vez que una app instalada
se actualiza sola (el actualizador descarga el instalador de la versión nueva). Por eso:
  - las descargas de la última versión aproximan cuántas computadoras la tienen (instalaciones nuevas + actualizadas);
  - una misma persona que descarga dos veces suma dos.
"""
import json
import urllib.request

REPO = 'pramirezzz00-crypto/AUDIOTALLER'


def releases():
    req = urllib.request.Request(f'https://api.github.com/repos/{REPO}/releases?per_page=50',
                                 headers={'User-Agent': 'AudioTaller-descargas', 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read().decode('utf-8'))


def system(name):
    n = name.lower()
    if n.endswith('.exe'):
        return 'Windows'
    if n.endswith('.dmg'):
        return 'Mac (chip Apple)' if 'arm64' in n else 'Mac (Intel)'
    return None


def main():
    data = [r for r in releases() if not r.get('draft')]
    totals = {}
    print(f"{'Versión':<10}{'Windows':>10}{'Mac (chip Apple)':>18}{'Mac (Intel)':>13}{'Total':>8}")
    for release in data:
        row = {'Windows': 0, 'Mac (chip Apple)': 0, 'Mac (Intel)': 0}
        for asset in release.get('assets', []):
            key = system(asset['name'])
            if key:
                row[key] += asset['download_count']
                totals[key] = totals.get(key, 0) + asset['download_count']
        print(f"{release['tag_name']:<10}{row['Windows']:>10}{row['Mac (chip Apple)']:>18}{row['Mac (Intel)']:>13}{sum(row.values()):>8}")
    if data:
        print(f"{'Total':<10}{totals.get('Windows', 0):>10}{totals.get('Mac (chip Apple)', 0):>18}{totals.get('Mac (Intel)', 0):>13}{sum(totals.values()):>8}")
        print(f"\nÚltima versión: {data[0]['tag_name']} ({data[0]['html_url']})")


if __name__ == '__main__':
    main()
