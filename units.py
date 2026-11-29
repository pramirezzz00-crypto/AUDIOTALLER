"""Números y unidades según el Sistema Internacional, para textos que ve el usuario (planillas, PDF, avisos).

Coma decimal (como se usa en Argentina), miles separados con un espacio fino que no se corta, un espacio entre el
número y la unidad, y tamaños de archivo con prefijos del SI (1 kB = 1000 B).
"""
SPACE = ' '


def decimal(value, digits=1):
    """1234.5 → «1 234,5»; 44.1 → «44,1»; 48.0 → «48»."""
    number = round(float(value), digits)
    text = f'{abs(number):.{digits}f}'.rstrip('0').rstrip('.') if digits else f'{abs(number):.0f}'
    whole, _, fraction = text.partition('.')
    if len(whole) > 3:
        groups = []
        while whole:
            groups.insert(0, whole[-3:]); whole = whole[:-3]
        whole = SPACE.join(groups)
    return ('-' if number < 0 else '') + whole + (',' + fraction if fraction else '')


def khz(hertz):
    return decimal(hertz / 1000, 1) + ' kHz'


def size(n):
    n = float(n or 0)
    for unit, factor in (('GB', 1e9), ('MB', 1e6), ('kB', 1e3)):
        if n >= factor:
            return decimal(n / factor, 1) + ' ' + unit
    return decimal(n, 0) + ' B'
