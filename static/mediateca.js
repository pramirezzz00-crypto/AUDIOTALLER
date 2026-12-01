// Mediateca (antes «Catálogo»): además de los audios y los micrófonos, todos los demás archivos del programa
// —videos y tomas por tipo de plano, PDF, sesiones de DAW, sesiones de edición y otros— con su origen,
// los archivos relacionados (el mismo archivo en otros formatos) y un acceso al diagrama de la sesión.
const MEDIA_TABS = [['', 'Audios'], ['video', 'Videos'], ['pdf', 'PDF'], ['daw', 'Sesiones de DAW'], ['edicion', 'Sesiones de edición'], ['otros', 'Otros archivos'], ['mics', 'Micrófonos']];
const media = {cache: {}, counts: {}, q: '', plano: '', escena: '', final: false, open: ''};
const MEDIA_INFO = {video: 'Videos finales, cortes, tomas, referencias y entregas de los audiovisuales. Filtrá las tomas por tipo de plano y escena.',
    pdf: 'Presupuestos guardados, fichas técnicas de micrófonos y documentos vinculados a canciones y audiovisuales.',
    daw: 'Todas las sesiones de DAW de cada canción (Cubase, REAPER, FL Studio, Ableton…). «Ver diagrama» abre la producción con sus etapas.',
    edicion: 'Proyectos de Premiere Pro, DaVinci Resolve, Final Cut y otros editores de cada audiovisual.',
    otros: 'Todo lo vinculado que no es audio, video, PDF ni sesión: imágenes, documentos, planillas…'};

function catViewSeg() {
    return `<div class="seg media-tabs" role="radiogroup" aria-label="Sección de la Mediateca">${MEDIA_TABS.map(([k, l]) => {
        const n = k && k !== 'mics' ? media.counts[k] : null;
        return `<button role="radio" aria-checked="${(cat.view || '') === k}" class="${(cat.view || '') === k ? 'is-on' : ''}" onclick="mediaTab('${k}')">${l}${n ? ` <span class="mono">${n}</span>` : ''}</button>`;
    }).join('')}</div>`;
}
function mediaTab(kind) {
    cat.view = kind;
    if (kind === 'mics') return openMicLibrary().catch(report);
    if (!kind) return paintCatalog();
    media.q = ''; media.plano = ''; media.escena = '';
    loadMedia(kind).catch(report);
}
async function loadMedia(kind) {
    const r = await api('/api/mediateca?tipo=' + kind);
    media.cache[kind] = r.archivos; media.counts = r.cantidades;
    paintMediaFiles();
}
// Al abrir la Mediateca se cuentan los archivos de cada pestaña (en segundo plano).
function mediaCounts() { api('/api/mediateca?tipo=pdf').then(r => { media.counts = r.cantidades; media.cache.pdf = r.archivos; if (trail.at(-1) === 'catalogPane' && !cat.view) { const seg = document.querySelector('.media-tabs'); if (seg) seg.outerHTML = catViewSeg(); } }).catch(() => {}); }

function mediaVisible(kind) {
    const q = projectText(media.q.trim());
    return (media.cache[kind] || []).filter(f => (!q || projectText([f.nombre, f.detalle, f.artista, f.disco, f.cancion, f.audiovisual, f.presupuesto, f.microfono, f.plano, f.escena].join(' ')).includes(q))
        && (!media.plano || f.plano === media.plano) && (!media.escena || f.escena === media.escena) && (!media.final || f.final));
}
function mediaOrigin(f) {
    const parts = [];
    if (f.artista) parts.push(`<span>${esc(f.artista)}</span>`);
    if (f.disco_id) parts.push(`<button class="link" onclick="openGlobalAlbum('${f.disco_id}','${f.artista_id}').catch(report)">◉ ${esc(f.disco)}</button>`);
    if (f.cancion_id) parts.push(`<button class="link" onclick="openSong('${f.cancion_id}').catch(report)">♫ ${esc(f.cancion)}</button>`);
    if (f.audiovisual_id) parts.push(`<button class="link" onclick="openAv('${f.audiovisual_id}').catch(report)">▶ ${esc(f.audiovisual)}</button>`);
    if (f.presupuesto_id) parts.push(`<button class="link" onclick="go('budgetsPane');renderBudgetsPane('${f.presupuesto_id}').catch(report)">▤ ${esc(f.presupuesto)}</button>`);
    if (f.microfono) parts.push(`<span>🎙 ${esc(f.microfono)}</span>`);
    return parts.join(' · ') || '<span class="muted">—</span>';
}
function mediaDiagram(f) {
    if (f.tipo === 'daw' && f.cancion_id) return `<button class="mk-btn" onclick="openSong('${f.cancion_id}').catch(report)" title="Abrir la producción con todas sus sesiones ordenadas por etapa">Ver diagrama</button>`;
    if (f.tipo === 'edicion' && f.audiovisual_id) return `<button class="mk-btn" onclick="openAv('${f.audiovisual_id}').catch(report)" title="Abrir el audiovisual con sus etapas, planos y cortes">Ver diagrama</button>`;
    return '';
}
function paintMediaFiles() {
    const root = $('catalogPane'), kind = cat.view;
    if (!media.cache[kind]) { root.innerHTML = `<header class="mk-head"><h1>Mediateca</h1><p class="muted">Cargando…</p></header>`; return loadMedia(kind).catch(report); }
    const list = mediaVisible(kind), all = media.cache[kind];
    const planes = [...new Set(all.map(f => f.plano).filter(Boolean))].sort(), scenes = [...new Set(all.map(f => f.escena).filter(Boolean))];
    const keepFocus = document.activeElement?.id === 'mediaQ';
    root.innerHTML = `<header class="mk-head"><h1>Mediateca</h1><p class="muted">${esc(MEDIA_INFO[kind] || '')} · ${countLabel(all.length, 'archivo', 'archivos')}</p></header>
      <div class="mk-tools">${catViewSeg()}<label class="mk-search"><input id="mediaQ" type="search" placeholder="Buscar por nombre, artista, disco, canción, escena…" value="${esc(media.q)}"></label>
        ${kind === 'video' ? `<select aria-label="Tipo de plano" onchange="media.plano=this.value;paintMediaFiles()"><option value="">Todos los planos</option>${planes.map(p => `<option ${media.plano === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <select aria-label="Escena" onchange="media.escena=this.value;paintMediaFiles()"><option value="">Todas las escenas</option>${scenes.map(p => `<option ${media.escena === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <button class="mk-pill ${media.final ? 'is-on' : ''}" onclick="media.final=!media.final;paintMediaFiles()">Solo videos finales</button>` : ''}${viewSeg('archivos')}</div>
      ${mediaLostBanner(all)}
      <table class="mk-table media-table" data-view="archivos"><thead><tr><th>Archivo</th><th>${kind === 'video' ? 'Detalle · plano' : 'Detalle'}</th><th>Pertenece a</th><th>Relacionados</th><th></th></tr></thead><tbody>
      ${list.map((f, i) => `<tr class="${f.disponible ? '' : 'is-missing'}" data-ctx-path="${esc(f.ruta)}"><td><strong>${esc(f.nombre)}</strong><small class="mono">${esc(f.ext.toUpperCase())}</small>${f.disponible ? '' : '<small class="media-lost-tag" title="Se movió a mano, se borró de la carpeta o la unidad externa no está conectada">ⓘ Se perdió la ubicación del archivo</small>'}</td>
        <td>${esc(f.detalle || '')}${f.plano ? ` <span class="mk-tag">${esc(f.plano)}</span>` : ''}${f.final ? ' <span class="ok-green">★ final</span>' : ''}</td>
        <td class="media-origin">${mediaOrigin(f)}</td>
        <td>${f.relacionados?.length ? `<details class="menu"><summary class="menu-button">${countLabel(f.relacionados.length, 'formato', 'formatos')}</summary><div class="menu-list">${f.relacionados.map(r => `<button onclick="mediaOpen(${esc(JSON.stringify(r))}).catch(report)">${esc(r.split(/[\\/]/).pop())}</button>`).join('')}</div></details>` : '<span class="muted">—</span>'}</td>
        <td class="row-tight"><button class="mk-btn" ${f.disponible ? '' : 'disabled'} onclick="mediaOpen(${esc(JSON.stringify(f.ruta))}).catch(report)">Abrir</button>
          <button class="mk-btn" ${f.disponible ? '' : 'disabled'} onclick="mediaOpen(${esc(JSON.stringify(f.ruta))}, true).catch(report)" title="Ver el archivo en su carpeta">Carpeta</button>${mediaDiagram(f)}</td></tr>`).join('')
        || `<tr><td colspan="5" class="muted">${all.length ? 'Ningún archivo coincide con la búsqueda.' : 'Todavía no hay archivos de este tipo vinculados a tus producciones.'}</td></tr>`}</tbody></table>`;
    const q = $('mediaQ');
    q.oninput = () => { media.q = q.value; const pos = q.selectionStart; paintMediaFiles(); $('mediaQ').focus(); $('mediaQ').setSelectionRange(pos, pos); };
    if (keepFocus) q.focus();
}
async function mediaOpen(path, folder) { await api('/api/mediateca/abrir', body({ruta: path, carpeta: !!folder})); }

// Archivos que ya no están donde se guardaron: aviso en rojo y opción de limpiarlos de la vista (no se borra nada).
function mediaLostBanner(all) {
    const lost = all.filter(f => !f.disponible);
    if (!lost.length) return '';
    return `<div class="media-lost" role="alert"><span class="media-lost-i" aria-hidden="true">i</span>
      <div><b>${lost.length === 1 ? 'Se perdió la ubicación de 1 archivo' : `Se perdió la ubicación de ${lost.length} archivos`}.</b>
        Posiblemente se movió a mano o se borró de la carpeta, o la unidad externa no está conectada. AudioTaller solo guardaba dónde estaba.</div>
      <button class="mk-btn" onclick="mediaCleanLost().catch(report)" title="Deja de mostrarlos. Si el archivo vuelve a su lugar, aparece otra vez.">Limpiar de la vista</button></div>`;
}
async function mediaCleanLost() {
    const kind = cat.view, rutas = (media.cache[kind] || []).filter(f => !f.disponible).map(f => f.ruta);
    await api('/api/mediateca/perdidos/quitar', body({rutas}));
    media.cache = {};
    paintMediaFiles();
}
