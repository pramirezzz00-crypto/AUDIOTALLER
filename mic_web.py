"""Imágenes de la página de un micrófono (fabricante o tienda) para buscar su curva y su foto.

Lo pide el productor con un enlace. Se descarga solo la página y sus imágenes (con límites de tamaño y cantidad);
no se ejecuta nada de la página. Solo direcciones públicas http(s): nunca la propia PC ni la red local.
"""
import html
import ipaddress
import re
import socket
import urllib.request
from urllib.parse import urljoin, urlparse

MAX_PAGE = 3 * 1024 * 1024
MAX_IMAGE = 8 * 1024 * 1024
MAX_IMAGES = 14
IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp')
AGENT = 'Mozilla/5.0 (AudioTaller; ficha de micrófono)'


def public_url(url):
    parts = urlparse(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise ValueError('Pegá el enlace completo de la página (empieza con https://).')
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(parts.hostname, None)}
    except OSError:
        raise ValueError('No se encontró esa página. Revisá el enlace y tu conexión a Internet.') from None
    for address in addresses:
        ip = ipaddress.ip_address(address.split('%')[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise ValueError('Ese enlace apunta a una dirección local: usá la página pública del fabricante o de la tienda.')
    return url


def download(url, limit):
    public_url(url)
    request = urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept': '*/*'})
    with urllib.request.urlopen(request, timeout=15) as response:
        public_url(response.geturl())   # también después de una redirección
        data = response.read(limit + 1)
        kind = response.headers.get('Content-Type', '')
    if len(data) > limit:
        raise ValueError('Archivo demasiado grande.')
    return data, kind


def image_links(page, base):
    """Imágenes de la página: la principal (og:image) primero, después las de la galería del producto."""
    found = []
    og = re.findall(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', page, re.I)
    og += re.findall(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', page, re.I)
    for attr in ('data-large_image', 'data-zoom-image', 'data-full', 'data-src', 'src', 'href'):
        found += re.findall(attr + r'\s*=\s*["\']([^"\']+)', page, re.I)
    for srcset in re.findall(r'srcset\s*=\s*["\']([^"\']+)', page, re.I):
        found += [part.strip().split(' ')[0] for part in srcset.split(',') if part.strip()]
    out = []
    for link in og + found:
        link = urljoin(base, html.unescape(link.strip()))
        path = urlparse(link).path.lower()
        if path.endswith(IMAGE_EXT) and link not in out and not re.search(r'(logo|icon|favicon|sprite|placeholder|avatar)', path):
            out.append(link)
    # Tamaños chicos de WordPress («-150x150») se prueban después de los originales.
    out.sort(key=lambda u: bool(re.search(r'-\d{2,3}x\d{2,3}\.', u)))
    return out, (urljoin(base, html.unescape(og[0])) if og else '')


def fetch_page_images(url):
    """Devuelve ([(nombre, bytes)…], (nombre, bytes) de la foto o None)."""
    data, kind = download(url, MAX_PAGE)
    if 'html' not in kind and not data.lstrip()[:200].lower().startswith((b'<!doctype', b'<html')):
        raise ValueError('Ese enlace no es una página web. Si es la imagen de la curva, guardala y subila.')
    page = data.decode('utf-8', errors='replace')
    links, main = image_links(page, url)
    images = []
    for link in links[:MAX_IMAGES * 2]:
        if len(images) >= MAX_IMAGES:
            break
        try:
            body, _ = download(link, MAX_IMAGE)
        except Exception:
            continue
        images.append((urlparse(link).path.rsplit('/', 1)[-1] or 'imagen.png', body))
    photo = None
    if main:
        photo = next(((n, b) for n, b in images if main.endswith(n)), None)
    if not images:
        raise ValueError('No encontré imágenes en esa página. Guardá la imagen de la curva desde el navegador y subila.')
    return images, photo
