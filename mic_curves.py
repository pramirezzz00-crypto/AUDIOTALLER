"""Lee la curva de respuesta de un micrófono desde la imagen de su ficha o desde el PDF del manual.

Busca el marco del gráfico (las líneas largas de la grilla), sigue la línea de la curva columna por columna y la
convierte a Hz (eje logarítmico) y dB. Los ejes se proponen (20 Hz a 20 kHz, 5 dB por división de la grilla, 0 dB en
1 kHz) y el productor los puede corregir: la traza queda guardada para recalcular sin volver a leer la imagen.

Si la imagen no se entiende (poca resolución, escaneo torcido, varias curvas superpuestas) se devuelve `ok=False` y
la app deja la imagen tal como la subió el usuario. Nada de esto modifica el archivo original.
"""
import io
import math

MAX_SIDE = 1100
DB_PER_DIVISION = 5.0


def _open(data):
    from PIL import Image
    image = Image.open(io.BytesIO(data) if isinstance(data, (bytes, bytearray)) else data)
    image.load()
    image = image.convert('RGB')
    if max(image.size) > MAX_SIDE:
        scale = MAX_SIDE / max(image.size)
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))))
    return image


def _lines(counts, limit):
    """Índices (agrupados) donde una fila o columna es casi entera de línea: grilla o marco."""
    groups, current = [], []
    for i, c in enumerate(counts):
        if c >= limit:
            current.append(i)
        elif current:
            groups.append(current); current = []
    if current:
        groups.append(current)
    return [(g[0], g[-1]) for g in groups]


def trace_image(image):
    """Devuelve la traza normalizada al marco del gráfico, el marco y cuántas divisiones horizontales tiene la grilla."""
    w, h = image.size
    px = image.load()
    lum = [[0] * w for _ in range(h)]
    sat = [[0] * w for _ in range(h)]
    for y in range(h):
        row_l, row_s = lum[y], sat[y]
        for x in range(w):
            r, g, b = px[x, y]
            row_l[x] = (r * 299 + g * 587 + b * 114) // 1000
            row_s[x] = max(r, g, b) - min(r, g, b)
    gray = lambda x, y: lum[y][x] < 225 and sat[y][x] < 45
    rows = _lines([sum(1 for x in range(w) if gray(x, y)) for y in range(h)], 0.45 * w)
    cols = _lines([sum(1 for y in range(h) if gray(x, y)) for x in range(w)], 0.45 * h)
    if len(rows) >= 2 and len(cols) >= 2:
        x0, x1, y0, y1 = cols[0][1] + 1, cols[-1][0] - 1, rows[0][1] + 1, rows[-1][0] - 1
    else:   # sin grilla clara: se usa casi toda la imagen
        x0, x1, y0, y1 = round(w * 0.06), round(w * 0.96), round(h * 0.05), round(h * 0.92)
    if x1 - x0 < 60 or y1 - y0 < 40:
        return None
    grid_rows = {y for a, b in rows for y in range(a - 1, b + 2)}
    grid_cols = {x for a, b in cols for x in range(a - 1, b + 2)}
    # La curva suele ser de color (o negra y gruesa); la grilla es gris clara.
    colored = lambda x, y: sat[y][x] > 70 and lum[y][x] < 235
    dark = lambda x, y: lum[y][x] < 100
    span = range(x0, x1 + 1)
    count_colored = sum(1 for x in span for y in range(y0, y1 + 1) if colored(x, y))
    ink = colored if count_colored > 0.6 * (x1 - x0) else dark
    picks = {}
    previous = None
    for x in span:
        if x in grid_cols:
            continue
        ys = [y for y in range(y0, y1 + 1) if y not in grid_rows and ink(x, y)]
        if not ys:
            continue
        runs, start = [], ys[0]
        for a, b in zip(ys, ys[1:] + [None]):
            if b is None or b != a + 1:
                runs.append((start, a)); start = b
        centers = [(a + b) / 2 for a, b in runs if b - a < (y1 - y0) * 0.25]   # una columna entera no es la curva
        if not centers:
            continue
        y = min(centers, key=lambda c: abs(c - previous)) if previous is not None else sorted(centers)[len(centers) // 2]
        if previous is not None and abs(y - previous) > (y1 - y0) * 0.2:
            continue   # salto grande: texto o leyenda, no la curva
        picks[x] = previous = y
    width, height = x1 - x0, y1 - y0
    coverage = len(picks) / max(1, width - len(grid_cols & set(span)))
    trace = [[round((x - x0) / width, 4), round((y - y0) / height, 4)] for x, y in sorted(picks.items())]
    steps = sorted(abs(b[1] - a[1]) for a, b in zip(trace, trace[1:]))
    smooth = steps[len(steps) // 2] if steps else 1
    # Divisiones por el espaciado más común entre líneas: la curva puede tapar alguna línea de la grilla.
    centers = [(a + b) / 2 for a, b in rows]
    gaps = sorted(b - a for a, b in zip(centers, centers[1:]) if b - a > 4)
    divisions = round((centers[-1] - centers[0]) / gaps[len(gaps) // 2]) if len(rows) >= 2 and gaps else 0
    return dict(traza=trace, marco=[round(x0 / w, 4), round(y0 / h, 4), round(x1 / w, 4), round(y1 / h, 4)], tam=[w, h],
                divisiones=divisions or 6, cobertura=round(coverage, 3), suavidad=round(smooth, 4))


def axes_for(found, f0=20.0, f1=20000.0):
    """Ejes propuestos: 5 dB por división y 0 dB en 1 kHz (como se publican casi todas las curvas de micrófonos)."""
    span = DB_PER_DIVISION * found['divisiones']
    at_1k = value_at(found['traza'], (math.log10(1000) - math.log10(f0)) / (math.log10(f1) - math.log10(f0)))
    top = round(span * (at_1k if at_1k is not None else 0.5) * 2) / 2
    return dict(f0=f0, f1=f1, top=top, bottom=round((top - span) * 2) / 2)


def value_at(trace, xf):
    if not trace:
        return None
    if xf <= trace[0][0]:
        return trace[0][1]
    for a, b in zip(trace, trace[1:]):
        if a[0] <= xf <= b[0]:
            return a[1] + (b[1] - a[1]) * ((xf - a[0]) / (b[0] - a[0]) if b[0] > a[0] else 0)
    return trace[-1][1]


def points_from(trace, axes, count=48):
    """Pasa la traza a [Hz, dB] con los ejes dados, en frecuencias repartidas en escala logarítmica."""
    f0, f1, top, bottom = (float(axes[k]) for k in ('f0', 'f1', 'top', 'bottom'))
    if not (0 < f0 < f1) or top == bottom or not trace:
        return []
    first, last = trace[0][0], trace[-1][0]
    out = []
    for i in range(count):
        xf = first + (last - first) * i / (count - 1)
        yf = value_at(trace, xf)
        hz = 10 ** (math.log10(f0) + xf * (math.log10(f1) - math.log10(f0)))
        if 10 <= hz <= 40000:
            out.append([round(hz, 1), round(top - yf * (top - bottom), 1)])
    return out


def good(found):
    return bool(found) and found['cobertura'] >= 0.55 and found['suavidad'] <= 0.03 and len(found['traza']) >= 40


def read_curve(data, is_pdf=False):
    """Lee la curva de una imagen o de un PDF. Devuelve (resultado, imagen PNG elegida o None)."""
    try:
        import PIL  # noqa: F401
    except ImportError:
        return dict(ok=False, mensaje='Esta instalación no puede leer imágenes. Quedó tu archivo para consultarlo.'), None
    candidates = []
    if is_pdf:
        try:
            import logging
            from pypdf import PdfReader
            logging.getLogger('pypdf').setLevel(logging.CRITICAL)   # un PDF raro no debe llenar el registro
            reader = PdfReader(io.BytesIO(data))
            for page in reader.pages[:40]:
                for picture in page.images:
                    try:
                        image = _open(picture.data)
                    except Exception:
                        continue
                    if image.width >= 250 and image.height >= 150:
                        candidates.append(image)
                    if len(candidates) >= 12:
                        break
        except Exception:
            return dict(ok=False, mensaje='No pude abrir el PDF. Quedó tu archivo para consultarlo.'), None
    else:
        try:
            candidates.append(_open(data))
        except Exception:
            return dict(ok=False, mensaje='No pude abrir la imagen. Quedó tu archivo para consultarlo.'), None
    best, best_image = None, None
    for image in candidates:
        try:
            found = trace_image(image)
        except Exception:
            continue
        if good(found) and (not best or found['cobertura'] > best['cobertura']):
            best, best_image = found, image
    if not best:
        where = 'en las imágenes del PDF' if is_pdf else 'en la imagen'
        return dict(ok=False, mensaje=f'No pude reconocer la curva {where} (puede ser poco legible o venir como dibujo dentro del PDF). '
                                      'Quedó tu archivo para consultarlo; si querés, cargá los puntos a mano.'), None
    axes = axes_for(best)
    png = None
    if is_pdf:
        buffer = io.BytesIO(); best_image.save(buffer, 'PNG'); png = buffer.getvalue()
    return dict(ok=True, traza=best['traza'], marco=best['marco'], tam=best['tam'], ejes=axes, puntos=points_from(best['traza'], axes),
                mensaje='Curva leída de la imagen. Revisá los ejes: si el gráfico usa otra escala, corregila y se recalcula.'), png
