"""Deshacer general: cada borrado de AudioTaller se puede revertir con Ctrl+Z.

Mientras dura una operación de borrado (un «lote»), unos triggers de SQLite copian en `deshacer_filas` cada fila que se
borra o se modifica (su versión anterior) y anotan las que se agregan. Deshacer recorre el lote al revés: vuelve a poner
las filas borradas o modificadas y quita las agregadas. Funciona igual en todas las secciones, también en las que se
sumen más adelante, porque los triggers se arman a partir de las tablas que existen.

Solo toca la base de datos: los archivos del usuario nunca se mueven ni se borran desde acá.
"""
import json
import re
import threading
import uuid

JOURNAL_TABLES = ('deshacer_actual', 'deshacer_filas')
KEEP_BATCHES = 60
_lock = threading.Lock()
_ready = {}   # base → firma de tablas con triggers ya instalados

# Operaciones que borran o quitan algo. Las que borran archivos del disco o que ya tienen su propia restauración
# (papelera de archivos, borrado definitivo, plugins) quedan afuera.
UNDOABLE = re.compile(r'/(borrar|quitar|eliminar)$|^/api/papelera-entidades/[^/]+/[^/]+$')
EXCLUDED = re.compile(r'^/api/(papelera/|papelera-entidades/[^/]+$|plugins/)')


def is_undoable(method, path):
    if EXCLUDED.search(path):
        return False
    if method == 'DELETE':
        return True
    return method == 'POST' and bool(UNDOABLE.search(path)) and not path.endswith('/restaurar')


def lit(value):
    return "'" + value.replace("'", "''") + "'"


def q(name):
    return '"' + name.replace('"', '""') + '"'


def install(db):
    """Crea (o actualiza) las tablas del registro y un trigger por tabla y operación."""
    db.execute('CREATE TABLE IF NOT EXISTS deshacer_actual(id INTEGER PRIMARY KEY CHECK(id=1), lote TEXT)')
    db.execute('''CREATE TABLE IF NOT EXISTS deshacer_filas(n INTEGER PRIMARY KEY AUTOINCREMENT, lote TEXT NOT NULL, tabla TEXT NOT NULL,
                  op TEXT NOT NULL, fila TEXT NOT NULL, creado TEXT DEFAULT CURRENT_TIMESTAMP)''')
    db.execute('CREATE INDEX IF NOT EXISTS deshacer_filas_lote ON deshacer_filas(lote)')
    db.execute('INSERT OR IGNORE INTO deshacer_actual(id, lote) VALUES(1, NULL)')
    tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
              if r[0] not in JOURNAL_TABLES]
    signature = []
    for table in tables:
        cols = [r[1] for r in db.execute(f'PRAGMA table_info({q(table)})')]
        without_rowid = db.execute("SELECT sql FROM sqlite_master WHERE name=?", (table,)).fetchone()[0] or ''
        if 'WITHOUT ROWID' in without_rowid.upper() or not cols:
            continue
        signature.append((table, tuple(cols)))
    signature = tuple(signature)
    key = str(db.execute('PRAGMA database_list').fetchone()[2])
    if _ready.get(key) == signature:
        return
    existing = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'deshacer_%'")]
    for name in existing:
        db.execute(f'DROP TRIGGER IF EXISTS {q(name)}')
    current = "(SELECT lote FROM deshacer_actual WHERE id=1)"
    for table, cols in signature:
        def row(ref):
            parts = ["'__rowid'", f'{ref}.rowid']
            for c in cols:
                v = f'{ref}.{q(c)}'
                # Los BLOB no entran en JSON: se guardan en hexadecimal.
                parts += [lit(c), f"CASE WHEN typeof({v})='blob' THEN json_object('$blob', hex({v})) ELSE {v} END"]
            return 'json_object(' + ', '.join(parts) + ')'
        for op, event, ref in (('D', 'DELETE', 'OLD'), ('U', 'UPDATE', 'OLD'), ('I', 'INSERT', 'NEW')):
            name = q(f'deshacer_{op}_{table}')
            db.execute(f'''CREATE TRIGGER {name} AFTER {event} ON {q(table)} WHEN {current} IS NOT NULL BEGIN
                INSERT INTO deshacer_filas(lote, tabla, op, fila) VALUES({current}, {lit(table)}, '{op}', {row(ref)}); END''')
    _ready[key] = signature


def blob(value):
    if isinstance(value, str) and value.startswith('{"$blob":'):
        value = json.loads(value)
    return bytes.fromhex(value['$blob']) if isinstance(value, dict) and '$blob' in value else value


def begin(db):
    batch = uuid.uuid4().hex
    install(db)
    db.execute('UPDATE deshacer_actual SET lote=? WHERE id=1', (batch,))
    return batch


def end(db, batch):
    """Cierra el lote. Devuelve el identificador si se registró algo (para ofrecer Deshacer)."""
    db.execute('UPDATE deshacer_actual SET lote=NULL WHERE id=1 AND lote=?', (batch,))
    count = db.execute('SELECT COUNT(*) FROM deshacer_filas WHERE lote=?', (batch,)).fetchone()[0]
    old = [r[0] for r in db.execute('SELECT lote FROM deshacer_filas GROUP BY lote ORDER BY MAX(n) DESC LIMIT -1 OFFSET ?', (KEEP_BATCHES,))]
    for lote in old:
        db.execute('DELETE FROM deshacer_filas WHERE lote=?', (lote,))
    return batch if count else ''


def undo(db, batch):
    """Revierte un lote: lo agregado se quita y lo borrado o modificado vuelve a como estaba."""
    rows = db.execute('SELECT n, tabla, op, fila FROM deshacer_filas WHERE lote=? ORDER BY n DESC', (batch,)).fetchall()
    if not rows:
        raise ValueError('Ya no se puede deshacer esa acción (pasó mucho tiempo o ya se deshizo).')
    columns = {}
    db.execute('PRAGMA defer_foreign_keys=ON')
    for _, table, op, raw in rows:
        data = json.loads(raw)
        rowid = data.pop('__rowid', None)
        if table not in columns:
            columns[table] = {r[1] for r in db.execute(f'PRAGMA table_info({q(table)})')}
        if op == 'I':
            db.execute(f'DELETE FROM {q(table)} WHERE rowid=?', (rowid,))
            continue
        values = {k: blob(v) for k, v in data.items() if k in columns[table]}
        names = list(values)
        db.execute(f'INSERT OR REPLACE INTO {q(table)}(rowid, {", ".join(q(n) for n in names)}) VALUES(?, {", ".join("?" for _ in names)})',
                   [rowid] + [values[n] for n in names])
    db.execute('DELETE FROM deshacer_filas WHERE lote=?', (batch,))
