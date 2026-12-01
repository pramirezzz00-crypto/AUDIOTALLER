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
    def follow(ink):
        picks, previous, crowded, seen = {}, None, 0, 0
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
            seen += 1
            # Varias líneas separadas en la misma columna: hay más de una curva (filtro, efecto de proximidad…).
            if sum(1 for i, c in enumerate(centers) if all(abs(c - d) > (y1 - y0) * 0.06 for d in centers[:i])) >= 2:
                crowded += 1
            y = min(centers, key=lambda c: abs(c - previous)) if previous is not None else sorted(centers)[len(centers) // 2]
            if previous is not None and abs(y - previous) > (y1 - y0) * 0.2:
                continue   # salto grande: texto o leyenda, no la curva
            picks[x] = previous = y
        return picks, crowded / max(1, seen)

    # La curva suele ser de color, o negra y gruesa sobre una grilla gris clara: se prueban las dos y queda la más completa.
    attempts = [follow(lambda x, y: sat[y][x] > 70 and lum[y][x] < 235), follow(lambda x, y: lum[y][x] < 100)]
    picks, crowded = max(attempts, key=lambda a: len(a[0]))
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
                divisiones=divisions or 6, cobertura=round(coverage, 3), suavidad=round(smooth, 4),
                superpuestas=round(crowded, 3))


def panels(image):
    """Gráficos apilados en la misma imagen (por ejemplo «Frente» arriba y «Atrás» abajo): devuelve sus franjas.

    Se buscan las líneas largas horizontales (grilla y marcos). Donde dos líneas quedan muy juntas (el borde de abajo de
    un gráfico y el de arriba del siguiente) o muy separadas (una franja blanca entre gráficos), empieza otro gráfico.
    """
    w, h = image.size
    px = image.load()

    def gray(x, y):
        r, g, b = px[x, y]
        return (r * 299 + g * 587 + b * 114) // 1000 < 225 and max(r, g, b) - min(r, g, b) < 45
    rows = _lines([sum(1 for x in range(0, w, 2) if gray(x, y)) * 2 for y in range(h)], 0.45 * w)
    if len(rows) < 4:
        return []
    merged = [list(rows[0])]
    for r in rows[1:]:
        if r[0] - merged[-1][1] <= max(6, h * 0.025):   # borde grueso o doble: una sola línea
            merged[-1][1] = r[1]
        else:
            merged.append(list(r))
    centers = [(a + b) / 2 for a, b in merged]
    if len(centers) < 4:
        return []
    gaps = [b - a for a, b in zip(centers, centers[1:])]
    typical = sorted(gaps)[len(gaps) // 2]
    cuts = []   # (fin del gráfico anterior, inicio del siguiente) como índices de línea
    for i, gap in enumerate(gaps):
        if gap > typical * 2.6:
            cuts.append((i, i + 1))       # franja blanca entre gráficos
        elif gap < typical * 0.75:
            cuts.append((i + 1, i + 1))   # el gráfico de arriba termina en el borde de arriba del de abajo
    if not cuts:
        return []
    out, first = [], 0
    for end, nxt in cuts + [(len(centers) - 1, None)]:
        top, bottom = merged[first][0], merged[end][1]
        if end - first >= 1 and bottom - top >= h * 0.15:
            out.append((max(0, top - 2), min(h, bottom + 3)))
        first = nxt if nxt is not None else first
    return out if len(out) >= 2 else []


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
    return bool(found) and found['cobertura'] >= 0.55 and found['suavidad'] <= 0.03 and len(found['traza']) >= 40 \
        and found.get('superpuestas', 0) < 0.25


def read_image(image):
    """Una o varias curvas de una imagen: si hay gráficos apilados se lee cada uno por separado."""
    w, h = image.size
    stacked = panels(image)
    if stacked:
        curves = []
        for i, (top, bottom) in enumerate(stacked):
            found = trace_image(image.crop((0, top, w, bottom)))
            if not good(found):
                return None, 'apiladas'
            m = found['marco']
            # El marco se pasa a coordenadas de la imagen completa (para dibujar la lectura encima).
            found['marco'] = [m[0], round((top + m[1] * (bottom - top)) / h, 4), m[2], round((top + m[3] * (bottom - top)) / h, 4)]
            found['tam'] = [w, h]
            found['nombre'] = f'Gráfico {i + 1} de {len(stacked)}'
            curves.append(found)
        return curves, ''
    found = trace_image(image)
    if found and found.get('superpuestas', 0) >= 0.25:
        return None, 'superpuestas'
    return ([dict(found, nombre='Respuesta')] if good(found) else None), ''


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
    best, best_image, reasons = None, None, set()
    for image in candidates:
        try:
            curves, reason = read_image(image)
        except Exception:
            continue
        reasons.add(reason)
        score = sum(c['cobertura'] for c in curves) / len(curves) if curves else 0
        if curves and (not best or score > best[0]):
            best, best_image = (score, curves), image
    if not best:
        where = 'en las imágenes del PDF' if is_pdf else 'en la imagen'
        mixed = bool(reasons & {'superpuestas', 'apiladas'})
        if mixed:
            message = ('El gráfico tiene varias curvas superpuestas (por ejemplo con el filtro activado o el efecto de proximidad). '
                       'Para no dibujar una curva equivocada, se conserva la imagen tal cual. Si querés, cargá cada curva a mano con su nombre.')
        else:
            message = (f'No pude reconocer la curva {where} (puede ser poco legible o venir como dibujo dentro del PDF). '
                       'Quedó tu archivo para consultarlo; si querés, cargá los puntos a mano.')
        png = None
        if is_pdf and candidates:   # igual se guarda la imagen más grande del PDF para verla
            buffer = io.BytesIO(); max(candidates, key=lambda i: i.width * i.height).save(buffer, 'PNG'); png = buffer.getvalue()
        return dict(ok=False, mensaje=message, superpuestas=mixed), png
    curves = []
    for c in best[1]:
        axes = axes_for(c)
        curves.append(dict(nombre=c['nombre'], traza=c['traza'], marco=c['marco'], ejes=axes, puntos=points_from(c['traza'], axes)))
    png = None
    if is_pdf:
        buffer = io.BytesIO(); best_image.save(buffer, 'PNG'); png = buffer.getvalue()
    first = curves[0]
    several = len(curves) > 1
    return dict(ok=True, curvas=curves, traza=first['traza'], marco=first['marco'], tam=best[1][0]['tam'], ejes=first['ejes'], puntos=first['puntos'],
                mensaje=(f'Se leyeron {len(curves)} gráficos (por ejemplo frente y atrás): poneles nombre en Editar. ' if several else 'Curva leída de la imagen. ')
                + 'Revisá los ejes: si el gráfico usa otra escala, corregila y se recalcula.'), png


def photo_from_pdf(data):
    """Foto del micrófono dentro del PDF de la ficha: la imagen más grande que no es un gráfico."""
    try:
        import logging
        from pypdf import PdfReader
        logging.getLogger('pypdf').setLevel(logging.CRITICAL)
        reader = PdfReader(io.BytesIO(data))
        best = None
        for page in reader.pages[:6]:
            for picture in page.images:
                try:
                    image = _open(picture.data)
                except Exception:
                    continue
                ratio = image.width / max(1, image.height)
                if image.width < 120 or image.height < 120 or not 0.15 <= ratio <= 1.6:
                    continue
                found = trace_image(image)
                if found and found['cobertura'] > 0.4:
                    continue   # es un gráfico, no la foto
                if not best or image.width * image.height > best.width * best.height:
                    best = image
        if best:
            buffer = io.BytesIO(); best.save(buffer, 'PNG')
            return buffer.getvalue()
    except Exception:
        return None
    return None
