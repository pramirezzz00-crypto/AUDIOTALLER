// Deshacer y rehacer en todo AudioTaller.
// Cada acción que se puede revertir se registra con atUndo.push({label, undo, redo}). Se deshace con el botón del aviso,
// con Ctrl+Z (Cmd+Z en Mac) y se rehace con Ctrl+Shift+Z / Ctrl+Y (Cmd+Shift+Z). Dentro de un campo de texto,
// esos atajos siguen siendo los del texto (deshacer lo escrito), como en cualquier programa.
const atUndo = {
    stack: [], redoStack: [], limit: 50,
    push(action) {
        if (!action || typeof action.undo !== 'function') return;
        this.stack.push(action); if (this.stack.length > this.limit) this.stack.shift();
        this.redoStack = [];
        undoToast(action.label || 'Acción realizada', true);
    },
    async undo() {
        const action = this.stack.pop();
        if (!action) return notify('No hay nada para deshacer.');
        try { await action.undo(); this.redoStack.push(action); undoToast('Deshecho: ' + (action.label || 'última acción'), false, true); }
        catch (error) { report(error); }
    },
    async redo() {
        const action = this.redoStack.pop();
        if (!action) return notify('No hay nada para rehacer.');
        try { await (action.redo || (() => {}))(); this.stack.push(action); undoToast('Rehecho: ' + (action.label || 'acción'), true); }
        catch (error) { report(error); }
    },
};
function undoToast(text, canUndo, canRedo) {
    let box = document.getElementById('undoToast');
    if (!box) { box = document.createElement('div'); box.id = 'undoToast'; box.className = 'undo-toast'; box.setAttribute('role', 'status'); document.body.append(box); }
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    box.innerHTML = `<span>${esc(text)}</span>${canUndo ? `<button type="button" data-undo>Deshacer <kbd>${mac ? '⌘Z' : 'Ctrl+Z'}</kbd></button>` : ''}${canRedo ? `<button type="button" data-redo>Rehacer</button>` : ''}`;
    box.querySelector('[data-undo]')?.addEventListener('click', () => atUndo.undo());
    box.querySelector('[data-redo]')?.addEventListener('click', () => atUndo.redo());
    box.classList.add('on');
    clearTimeout(box._t); box._t = setTimeout(() => box.classList.remove('on'), 7000);
}
const isTextField = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|button|range|color|file)$/.test(el.type || ''));
document.addEventListener('keydown', event => {
    if (isTextField(document.activeElement) || document.querySelector('dialog[open]')) return;
    if (typeof shortcutCapture !== 'undefined' && shortcutCapture) return;   // se está eligiendo un atajo
    // Los atajos se pueden cambiar en Configuración › Comandos de teclado (shortcuts.js).
    const map = typeof shortcutMap !== 'undefined' && shortcutMap.deshacer ? shortcutMap : {deshacer: 'Ctrl+Z', rehacer: 'Ctrl+Shift+Z', rehacer2: 'Ctrl+Y'};
    const combo = typeof shortcutOf === 'function' ? shortcutOf(event) : '';
    if (combo && combo === map.deshacer) { event.preventDefault(); atUndo.undo(); }
    else if (combo && (combo === map.rehacer || combo === map.rehacer2)) { event.preventDefault(); atUndo.redo(); }
});

// Deshacer general de borrados: el servidor guarda cómo estaba todo antes de borrar (undo_journal.py).
const UNDO_LABELS = [[/presupuestos/, 'Presupuesto movido a la Papelera'], [/papelera-entidades\/artista/, 'Artista movido a la Papelera'],
    [/papelera-entidades\/disco/, 'Disco movido a la Papelera'], [/papelera-entidades\/cancion/, 'Canción movida a la Papelera'],
    [/papelera-entidades\/audiovisual/, 'Audiovisual movido a la Papelera'], [/playlists\/[^/]+\/quitar/, 'Playlist quitada'], [/campanas/, 'Campaña quitada'],
    [/estudios/, 'Estudio borrado'], [/microfonos/, 'Micrófono quitado'], [/beats\/playlists/, 'Lista de beats eliminada'], [/beats/, 'Beat quitado'],
    [/lyrics\/collections/, 'Colección de letras eliminada'], [/lyrics/, 'Letra quitada'], [/scores\/collections/, 'Colección de partituras eliminada'],
    [/scores/, 'Partitura quitada'], [/creditos/, 'Crédito quitado'], [/notas/, 'Nota borrada'], [/mediateca\/perdidos/, 'Archivos perdidos limpiados de la vista']];
function atRefresh() {
    const page = document.body.dataset.page;
    if (typeof media === 'object' && media) media.cache = {};   // la Mediateca vuelve a leer los archivos
    if (page) go(page, true);
}
function atUndoServer(token, url, options) {
    const label = (UNDO_LABELS.find(([re]) => re.test(url)) || [null, 'Se borró'])[1];
    const action = {label, token,
        undo: async () => {
            const r = await fetch('/api/deshacer/' + action.token, {method: 'POST'});
            if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'No se pudo deshacer.');
            atRefresh();
        },
        redo: async () => {
            const r = await fetch(url, {headers: {'Content-Type': 'application/json'}, ...options});
            if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'No se pudo rehacer.');
            action.token = r.headers.get('X-Deshacer') || action.token;
            atRefresh();
        }};
    atUndo.push(action);
}
