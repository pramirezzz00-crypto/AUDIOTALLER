// Tipo de vista en cada sección: cuadrícula o lista (como «Iconos» y «Detalles» del explorador de archivos).
// Cada contenedor marcado con data-view="clave" toma la vista elegida; la elección se recuerda por sección en este equipo.
const VIEW_DEFAULTS = {audiovisual: 'grid', artistas: 'grid', campanas: 'list', mediateca: 'list', archivos: 'list', disco_av: 'grid'};
let VIEW = {};
try { VIEW = JSON.parse(localStorage.getItem('audiotaller-vistas') || '{}'); } catch { VIEW = {}; }
const viewOf = key => VIEW[key] || VIEW_DEFAULTS[key] || 'grid';
function viewSeg(key) {
    const mode = viewOf(key);
    return `<div class="seg view-seg" role="radiogroup" aria-label="Tipo de vista" data-view-seg="${key}">
      <button role="radio" aria-checked="${mode === 'grid'}" class="${mode === 'grid' ? 'is-on' : ''}" title="Cuadrícula" onclick="setView('${key}','grid')">▦</button>
      <button role="radio" aria-checked="${mode === 'list'}" class="${mode === 'list' ? 'is-on' : ''}" title="Lista" onclick="setView('${key}','list')">☰</button></div>`;
}
function setView(key, mode) {
    VIEW[key] = mode;
    try { localStorage.setItem('audiotaller-vistas', JSON.stringify(VIEW)); } catch {}
    applyViews(document);
    document.querySelectorAll(`[data-view-seg="${key}"]`).forEach(seg => { seg.outerHTML = viewSeg(key); });
}
function applyViews(root) {
    (root.querySelectorAll ? root : document).querySelectorAll('[data-view]').forEach(el => {
        const mode = viewOf(el.dataset.view);
        el.classList.toggle('is-list', mode === 'list'); el.classList.toggle('is-grid', mode === 'grid');
    });
}
// Las pantallas se dibujan con innerHTML: se aplica la vista a todo contenedor nuevo.
new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) { if (n.matches?.('[data-view]')) applyViews(n.parentNode || document); else if (n.querySelector?.('[data-view]')) applyViews(n); } })
    .observe(document.body, {childList: true, subtree: true});
