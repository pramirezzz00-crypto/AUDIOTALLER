// Comandos de teclado (como en Cubase): cada acción frecuente tiene un atajo que se puede cambiar en Configuración.
// Se hace clic en «Tecla», AudioTaller espera la combinación que toque el usuario y la registra.
// En Mac, «Ctrl» de los atajos por defecto se usa como Cmd (⌘).
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const SHORTCUT_COMMANDS = [
    ['deshacer', 'Edición', 'Deshacer', 'Ctrl+Z', () => atUndo.undo()],
    ['rehacer', 'Edición', 'Rehacer', 'Ctrl+Shift+Z', () => atUndo.redo()],
    ['rehacer2', 'Edición', 'Rehacer (alternativo)', 'Ctrl+Y', () => atUndo.redo()],
    ['buscar', 'Edición', 'Buscar en la sección', 'Ctrl+K', () => (document.querySelector('#catQ, #mediaQ, #homeSearch, #pplQ, #projectSearch, input[type=search]:not([hidden])') || {}).focus?.()],
    ['inicio', 'Ir a', 'Inicio', 'Alt+I', () => go('home')],
    ['producciones', 'Ir a', 'Producciones', 'Alt+P', () => openArtistManager(true)],
    ['mediateca', 'Ir a', 'Mediateca', 'Alt+M', () => openCatalog()],
    ['playlist', 'Ir a', 'Playlist', 'Ctrl+Shift+P', () => openPlaylists()],
    ['devoluciones', 'Ir a', 'Devoluciones', 'Alt+D', () => openFeedbackPane()],
    ['artistas', 'Ir a', 'Artistas', 'Alt+A', () => openArtistsPane()],
    ['presupuestos', 'Ir a', 'Presupuestos', 'Alt+R', () => go('budgetsPane')],
    ['lanzamientos', 'Ir a', 'Lanzamientos', 'Alt+L', () => openLaunches()],
    ['entidades', 'Ir a', 'Entidades', 'Alt+E', () => go('entidades')],
    ['configuracion', 'Ir a', 'Configuración', 'Ctrl+,', () => openConfig()],
    ['atras', 'Ir a', 'Volver atrás', 'Alt+ArrowLeft', () => back()],
    ['nuevo_artista', 'Crear', 'Nuevo artista', 'Ctrl+Shift+A', () => newArtist()],
    ['nueva_playlist', 'Crear', 'Nueva playlist', 'Ctrl+Shift+C', () => newPlaylistDialog()],
    ['nuevo_presupuesto', 'Crear', 'Nuevo presupuesto', 'Ctrl+Shift+B', () => { go('budgetsPane'); setTimeout(() => newBudget().catch(report), 300); }],
    ['nuevo_audiovisual', 'Crear', 'Nuevo audiovisual', 'Ctrl+Shift+V', () => newAvProject()],
    ['portal', 'Portal', 'Portal del artista', 'Ctrl+Shift+O', () => go('portalPane')],
];
// Atajos de fábrica de la 0.3.9: si el usuario no los cambió, pasan solos a los nuevos (Alt+número chocaba con Alt+64 = @).
const SHORTCUT_OLD_DEFAULTS = {inicio: 'Alt+1', producciones: 'Alt+2', mediateca: 'Alt+3', playlist: 'Alt+4', devoluciones: 'Alt+5', artistas: 'Alt+6',
    presupuestos: 'Alt+7', lanzamientos: 'Alt+8', nueva_playlist: 'Ctrl+Shift+P'};
let shortcutMap = {};
function shortcutDefaults() { return Object.fromEntries(SHORTCUT_COMMANDS.map(([id, , , combo]) => [id, combo])); }
function shortcutOf(event) {
    // Letras y números por su tecla física: en Mac, Option+P escribe «π» y en Windows Alt+teclado numérico escribe símbolos.
    const code = event.code || '';
    const key = /^Key[A-Z]$/.test(code) ? code.slice(3) : /^Digit\d$/.test(code) ? code.slice(5)
        : {' ': 'Space', ',': ',', '+': 'Plus'}[event.key] || (event.key.length === 1 ? event.key.toUpperCase() : event.key);
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return '';
    return [(event.ctrlKey || event.metaKey) && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', key].filter(Boolean).join('+');
}
const shortcutLabel = combo => !combo ? '—' : IS_MAC ? combo.replace('Ctrl+', '⌘').replace('Alt+', '⌥').replace('Shift+', '⇧') : combo;
async function loadShortcuts() {
    const saved = await api('/api/atajos').catch(() => ({}));
    for (const [id, old] of Object.entries(SHORTCUT_OLD_DEFAULTS)) if (saved[id] === old) delete saved[id];
    shortcutMap = {...shortcutDefaults(), ...saved};
}
loadShortcuts();
document.addEventListener('keydown', event => {
    if (event.defaultPrevented || document.querySelector('dialog[open]') || shortcutCapture) return;
    // Alt+teclado numérico (Alt+64 = @) y AltGr escriben caracteres: nunca son atajos.
    if (/^Numpad/.test(event.code || '') || event.getModifierState?.('AltGraph')) return;
    const combo = shortcutOf(event); if (!combo) return;
    const typing = isTextField(document.activeElement);
    // Dentro de un campo de texto, el teclado es para escribir: solo funcionan Ctrl+Shift+letra, Ctrl+, y Ctrl+K.
    if (typing && !/^(Ctrl\+Shift\+[A-Z]$|Ctrl\+,|Ctrl\+K)/.test(combo)) return;
    const command = SHORTCUT_COMMANDS.find(([id]) => shortcutMap[id] === combo);
    if (!command || ['deshacer', 'rehacer', 'rehacer2'].includes(command[0])) return;   // deshacer y rehacer los maneja undo.js
    event.preventDefault();
    try { const result = command[4](); result?.catch?.(report); } catch (error) { report(error); }
}, true);

// ── Configuración › Comandos de teclado ──
let shortcutCapture = null;
function shortcutsCardHtml() {
    const groups = [...new Set(SHORTCUT_COMMANDS.map(c => c[1]))];
    return `<section class="card upd-card" id="shortcutsCard" aria-labelledby="shortcutsTitle"><div><div class="eyebrow">Teclado</div><h2 id="shortcutsTitle">Comandos de teclado</h2>
      <p class="muted">Hacé clic en la tecla de un comando y tocá la combinación que quieras: se registra sola. Escape cancela, Retroceso lo deja sin atajo.${IS_MAC ? ' En Mac, Ctrl se usa como ⌘.' : ''}</p></div>
      <div class="kbd-groups">${groups.map(g => `<div class="kbd-group"><span class="avx-lbl">${esc(g)}</span>${SHORTCUT_COMMANDS.filter(c => c[1] === g).map(([id, , label]) => `<div class="kbd-row"><span>${esc(label)}</span>
        <button class="kbd-key ${shortcutCapture === id ? 'is-listening' : ''}" onclick="shortcutListen('${id}')">${shortcutCapture === id ? 'Tocá la combinación…' : esc(shortcutLabel(shortcutMap[id]))}</button></div>`).join('')}</div>`).join('')}</div>
      <div class="mig-card-actions"><button class="mk-btn" onclick="shortcutsReset().catch(report)">Volver a los atajos de fábrica</button></div></section>`;
}
function shortcutsRepaint() { const card = $('shortcutsCard'); if (card) card.outerHTML = shortcutsCardHtml(); }
function shortcutListen(id) { shortcutCapture = id; shortcutsRepaint(); }
document.addEventListener('keydown', async event => {
    if (!shortcutCapture) return;
    event.preventDefault(); event.stopPropagation();
    const id = shortcutCapture;
    if (event.key === 'Escape') { shortcutCapture = null; return shortcutsRepaint(); }
    const combo = event.key === 'Backspace' ? '' : shortcutOf(event);
    if (combo === null || (combo === '' && event.key !== 'Backspace')) return;   // esperando la tecla principal
    const taken = combo && SHORTCUT_COMMANDS.find(([other]) => other !== id && shortcutMap[other] === combo);
    shortcutCapture = null;
    if (taken) { shortcutsRepaint(); return notify(`«${shortcutLabel(combo)}» ya es el atajo de «${taken[2]}». Elegí otra combinación.`); }
    shortcutMap[id] = combo;
    await api('/api/atajos', body(shortcutMap)).catch(report);
    shortcutsRepaint(); notify(combo ? `Atajo guardado: ${shortcutLabel(combo)}` : 'Comando sin atajo.');
}, true);
async function shortcutsReset() { shortcutMap = shortcutDefaults(); await api('/api/atajos', body(shortcutMap)); shortcutsRepaint(); notify('Se restauraron los atajos de fábrica.'); }
