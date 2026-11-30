// Clic derecho: en los archivos aparece un menú propio (abrir, ver en la carpeta, ver el original, ir a la canción,
// mandar a la papelera…). En los campos de texto se deja el menú del sistema, que trae las correcciones del
// diccionario en español instalado (palabra subrayada en rojo y sugerencias, como en Word o Google Docs).
// En el resto de la pantalla no aparece nada (así no se recarga la página por error).
const ctxMenu = {el: null};
function ctxClose() { ctxMenu.el?.remove(); ctxMenu.el = null; }
function ctxShow(x, y, items) {
    ctxClose();
    const menu = document.createElement('div');
    menu.className = 'ctx-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}" ${it.disabled ? 'disabled' : ''}>${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button>`).join('');
    document.body.append(menu);
    const box = menu.getBoundingClientRect();
    menu.style.left = Math.min(x, innerWidth - box.width - 8) + 'px';
    menu.style.top = Math.min(y, innerHeight - box.height - 8) + 'px';
    menu.onclick = event => {
        const button = event.target.closest('button[data-i]'); if (!button) return;
        const item = items[Number(button.dataset.i)]; ctxClose();
        Promise.resolve().then(item.run).catch(report);
    };
    ctxMenu.el = menu;
    menu.querySelector('button:not([disabled])')?.focus();
}
async function ctxCopy(text) {
    try { if (window.pywebview?.api?.copy_text && await window.pywebview.api.copy_text(text)) return notify('Ruta copiada.'); await navigator.clipboard.writeText(text); notify('Ruta copiada.'); }
    catch { appPrompt({title: 'Copiá la ruta', value: text, confirmLabel: 'Listo'}); }
}
function ctxAudioItems(id, songId, name) {
    const open = que => api('/api/archivos/' + id + '/abrir', body({que}));
    return [
        {label: 'Escuchar', run: () => (typeof catPlay === 'function' && trail.at(-1) === 'catalogPane') ? catPlay(id) : openSong(songId, id)},
        {label: 'Abrir el archivo', hint: 'con el programa del sistema', run: () => open('archivo')},
        {label: 'Ver la copia en AudioTaller', hint: 'abre la carpeta de la canción', run: () => open('carpeta')},
        {label: 'Ver en la ubicación original', hint: 'de donde se incorporó', run: () => open('original')},
        '-',
        {label: 'Ir a la canción', run: () => openSong(songId, id)},
        {label: 'Agregar a una playlist…', run: async () => { if (typeof cat !== 'undefined') { cat.sel = new Set([id]); await catNewPlaylist(); } }},
        '-',
        {label: 'Mover a la papelera', danger: true, run: async () => {
            await api('/api/produccion/' + songId + '/papelera/' + id, body({}));
            const refresh = () => trail.at(-1) === 'catalogPane' ? refreshCatalog() : trail.at(-1) === 'songPane' ? openSong(songId) : null;
            await refresh();
            atUndo.push({label: `«${name || 'Archivo'}» se movió a la papelera`, undo: async () => { await api('/api/papelera/' + id + '/restaurar', body({})); await refresh(); },
                redo: async () => { await api('/api/produccion/' + songId + '/papelera/' + id, body({})); await refresh(); }});
        }},
    ];
}
function ctxPathItems(path) {
    return [
        {label: 'Abrir', run: () => mediaOpen(path)},
        {label: 'Ver en su carpeta', run: () => mediaOpen(path, true)},
        {label: 'Copiar la ruta', run: () => ctxCopy(path)},
    ];
}
document.addEventListener('contextmenu', event => {
    const target = event.target;
    if (isTextField(target) || target.closest('[contenteditable=true]')) {
        // Corrector: el menú del sistema trae las sugerencias. El campo tiene que tener la revisión activada.
        if (target.spellcheck === false && !/^(email|url|number|password|tel)$/.test(target.type || '')) target.spellcheck = true;
        ctxClose(); return;
    }
    const audio = target.closest('[data-ctx-audio]'), path = target.closest('[data-ctx-path]'), clip = target.closest('[data-clip^="file:"]');
    event.preventDefault();
    if (audio) return ctxShow(event.clientX, event.clientY, ctxAudioItems(audio.dataset.ctxAudio, audio.dataset.ctxSong, audio.dataset.ctxName));
    if (clip && typeof currentSong !== 'undefined' && currentSong) return ctxShow(event.clientX, event.clientY, ctxAudioItems(clip.dataset.clip.slice(5), currentSong.id, clip.textContent.trim().slice(0, 60)));
    if (path) return ctxShow(event.clientX, event.clientY, ctxPathItems(path.dataset.ctxPath));
    ctxClose();
});
document.addEventListener('pointerdown', event => { if (ctxMenu.el && !ctxMenu.el.contains(event.target)) ctxClose(); }, true);
document.addEventListener('keydown', event => { if (event.key === 'Escape') ctxClose(); });
window.addEventListener('blur', ctxClose); window.addEventListener('resize', ctxClose);
// Corrector ortográfico en español en los campos donde se escribe texto (letras, notas, biografías, devoluciones…).
document.addEventListener('focusin', event => {
    const el = event.target;
    if ((el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (!el.type || el.type === 'text' || el.type === 'search'))) && !el.hasAttribute('spellcheck')) {
        el.spellcheck = true; el.lang = el.lang || 'es';
    }
});
