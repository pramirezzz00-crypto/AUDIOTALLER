// Catálogo › Biblioteca de micrófonos: los micrófonos conocidos y los del productor, con su ficha técnica,
// la curva de respuesta (imagen de la ficha o puntos copiados de ella) y el patrón polar.
const mlib = {list: [], q: '', type: '', mine: false, sel: '', edit: false, polar: ''};
const ML_TYPES = [['', 'Todos'], ['Dinámico', 'Dinámicos'], ['Condensador', 'Condensadores'], ['válvulas', 'Válvulas'], ['Cinta', 'Cinta']];
// Ganancia según el ángulo de cada patrón (modelo teórico de primer orden).
const ML_PATTERNS = {
    'Omnidireccional': c => 1, 'Semicardioide': c => 0.7 + 0.3 * c, 'Cardioide': c => 0.5 + 0.5 * c,
    'Supercardioide': c => 0.37 + 0.63 * c, 'Hipercardioide': c => 0.25 + 0.75 * c, 'Figura 8': c => c,
};

function catViewSeg() {
    return `<div class="seg" role="radiogroup" aria-label="Sección del catálogo">${[['', 'Audios'], ['mics', 'Biblioteca de micrófonos']].map(([k, l]) =>
        `<button role="radio" aria-checked="${(cat.view || '') === k}" class="${(cat.view || '') === k ? 'is-on' : ''}" onclick="cat.view='${k}';${k ? 'openMicLibrary().catch(report)' : 'paintCatalog()'}">${l}</button>`).join('')}</div>`;
}
async function openMicLibrary() {
    cat.view = 'mics';
    mlib.list = await api('/api/microfonos');
    if (!mlib.sel || !mlib.list.some(m => m.modelo === mlib.sel)) mlib.sel = mlib.list.find(m => m.propio)?.modelo || mlib.list[0]?.modelo || '';
    renderMicLibrary();
}
const mlKey = model => String(model).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
function mlVisible() {
    const words = mlib.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return mlib.list.filter(m => (!mlib.mine || m.propio) && (!mlib.type || String(m.tipo).toLowerCase().includes(mlib.type.toLowerCase()))
        && words.every(w => [m.modelo, m.tipo, m.patron, m.caracteristicas, m.notas, m.phantom ? '48v phantom' : 'sin phantom'].join(' ').toLowerCase().includes(w)));
}
function renderMicLibrary() {
    const root = $('catalogPane'), list = mlVisible(), mic = mlib.list.find(m => m.modelo === mlib.sel);
    const keepFocus = document.activeElement?.id === 'mlQ';
    root.innerHTML = `
      <header class="mk-head"><h1>Mediateca</h1><p class="muted">Biblioteca de micrófonos · ${countLabel(mlib.list.length, 'micrófono', 'micrófonos')} · ${countLabel(mlib.list.filter(m => m.propio).length, 'tuyo', 'tuyos')}</p></header>
      <div class="mk-tools">${catViewSeg()}<label class="mk-search"><input id="mlQ" type="search" placeholder="Buscar por modelo o característica: «cinta», «válvulas», «figura 8», «voz»…" value="${esc(mlib.q)}"></label>
        <button class="mk-pill ${mlib.mine ? 'is-on' : ''}" onclick="mlib.mine=!mlib.mine;renderMicLibrary()">Solo los míos</button>
        <button class="mk-pill" onclick="mlNew()">+ Agregar micrófono</button></div>
      <div class="mk-chips">${ML_TYPES.map(([k, l]) => `<button class="mk-chip ${mlib.type === k ? 'is-on' : ''}" onclick="mlib.type='${k}';renderMicLibrary()">${l} <span>${mlib.list.filter(m => !k || String(m.tipo).toLowerCase().includes(k.toLowerCase())).length}</span></button>`).join('')}</div>
      <div class="ml-layout">
        <nav class="ml-list card" aria-label="Micrófonos">${list.map(m => `<button class="ml-item ${m.modelo === mlib.sel ? 'is-on' : ''}" onclick="mlib.sel=${esc(JSON.stringify(m.modelo))};mlib.edit=false;mlib.polar='';renderMicLibrary()">
            <span><b>${esc(m.modelo)}</b><small class="muted">${esc([m.tipo, m.patron].filter(Boolean).join(' · ') || 'Sin datos')}</small></span>
            <span class="ml-badges">${m.propio ? '<span class="chip">Tuyo</span>' : ''}${m.archivo ? '<span title="Tiene ficha">📄</span>' : ''}${m.curva || m.puntos?.length ? '<span title="Tiene curva">〰</span>' : ''}</span></button>`).join('')
          || '<p class="muted">Ningún micrófono coincide.</p>'}</nav>
        <section class="card ml-detail">${mic ? (mlib.edit ? mlForm(mic) : mlDetail(mic)) : '<p class="muted">Elegí un micrófono de la lista.</p>'}</section>
      </div>`;
    const q = $('mlQ');
    q.oninput = () => { mlib.q = q.value; const pos = q.selectionStart; renderMicLibrary(); $('mlQ').focus(); $('mlQ').setSelectionRange(pos, pos); };
    if (keepFocus) q.focus();
}
function mlDetail(m) {
    const key = m.key || mlKey(m.modelo);
    const patterns = /multi/i.test(m.patron) ? ['Cardioide', 'Omnidireccional', 'Figura 8', 'Hipercardioide'] : [Object.keys(ML_PATTERNS).find(p => String(m.patron).toLowerCase().startsWith(p.toLowerCase().slice(0, 6))) || ''];
    const polar = mlib.polar && patterns.includes(mlib.polar) ? mlib.polar : patterns[0];
    const curveFile = m.curva ? `/api/microfonos/${esc(key)}/ficha?tipo=curva` : '';
    return `<div class="ml-head"><div><div class="eyebrow">${m.propio ? 'Tu biblioteca' : 'Micrófono conocido'}</div><h2>${esc(m.modelo)}</h2>
        <p class="muted">${esc([m.tipo, m.patron, m.phantom ? 'necesita phantom 48 V' : 'sin phantom 48 V'].filter(Boolean).join(' · '))}</p>
        ${/cinta/i.test(m.tipo || '') && !/activa/i.test(m.tipo || '') ? '<p class="warn-amber">⚠ Cinta pasiva: no le pongas phantom power, puede dañarse.</p>' : ''}
        ${m.caracteristicas ? `<p>${esc(m.caracteristicas)}</p>` : ''}${m.notas ? `<p class="muted">${esc(m.notas)}</p>` : ''}</div>
        <div class="row-tight ml-actions"><button class="mk-btn" onclick="mlib.edit=true;renderMicLibrary()">${m.propio ? 'Editar' : 'Completar y guardar como mío'}</button>
          ${m.propio ? `<button class="link menu-danger" onclick="mlDelete(${esc(JSON.stringify(key))}).catch(report)">Quitar</button>` : ''}</div></div>
      <div class="ml-grid">
        <div class="ml-box"><div class="section-head"><h3>Patrón polar</h3>${patterns.length > 1 ? `<div class="seg">${patterns.map(p => `<button class="${p === polar ? 'is-on' : ''}" onclick="mlib.polar='${p}';renderMicLibrary()">${p}</button>`).join('')}</div>` : ''}</div>
          ${polar ? mlPolarSvg(polar) : '<p class="muted">Cargá el patrón del micrófono para verlo.</p>'}
          <small class="muted">${polar ? `${esc(polar)} teórico (rechazo en dB). En la práctica cambia con la frecuencia: mirá la ficha del fabricante.` : ''}</small></div>
        <div class="ml-box"><div class="section-head"><h3>Curva de respuesta</h3></div>
          ${m.puntos?.length ? mlCurveSvg(m.puntos) : ''}
          ${m.curva_auto && m.traza && curveFile ? mlOverlay(m, curveFile, key)
            : curveFile ? (/\.pdf$/i.test(m.curva) ? `<a class="btn-link" href="${curveFile}" target="_blank" rel="noopener noreferrer">Ver la curva (PDF) ↗</a>` : `<img class="ml-curve-img" src="${curveFile}" alt="Curva de respuesta de ${esc(m.modelo)}">`) : ''}
          ${m.curva && m.curva_auto === false ? '<p class="muted">No se pudo leer la curva automáticamente: queda tu archivo para consultarlo.</p>' : ''}
          ${!m.puntos?.length && !curveFile ? `<p class="muted">Todavía no tiene curva. Subí la imagen o el PDF del manual (AudioTaller la lee sola) o copiá los puntos (por ejemplo «50:-3, 1k:0, 6k:+4, 15k:-2») en «${m.propio ? 'Editar' : 'Completar'}».</p>` : ''}</div>
      </div>
      <div class="ml-box"><div class="section-head"><h3>Ficha técnica</h3></div>
        <div class="row-tight ml-files">${m.ficha_url ? `<a class="btn-link" href="${esc(m.ficha_url)}" target="_blank" rel="noopener noreferrer">Ficha del fabricante ↗</a>` : ''}
          ${m.archivo ? `<a class="btn-link" href="/api/microfonos/${esc(key)}/ficha" target="_blank" rel="noopener noreferrer">Abrir la ficha guardada</a>` : ''}
          <a class="btn-link" href="${esc(rpMicSearchUrl(m.modelo))}" target="_blank" rel="noopener noreferrer">Buscar la ficha en la web ↗</a></div>
        <div class="row-tight"><label class="mk-btn ml-upload">${m.archivo ? 'Reemplazar ficha' : 'Asociar ficha (PDF o imagen)'}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden onchange="mlUpload(${esc(JSON.stringify(m.modelo))},'ficha',this.files[0]).catch(report)"></label>
          <label class="mk-btn ml-upload">${m.curva ? 'Reemplazar curva' : 'Subir curva (imagen o PDF del manual)'}<input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" hidden onchange="mlUpload(${esc(JSON.stringify(m.modelo))},'curva',this.files[0]).catch(report)"></label></div>
        <p class="muted">Las fichas se guardan como copia dentro de AudioTaller; el archivo que elegís no se mueve ni se modifica.</p></div>`;
}
function mlPolarSvg(pattern) {
    const g = ML_PATTERNS[pattern], R = 110, C = 130, floor = -30;
    const radius = deg => { const v = Math.abs(g(Math.cos(deg * Math.PI / 180))); const db = v > 0 ? Math.max(floor, 20 * Math.log10(v)) : floor; return (db - floor) / -floor * R; };
    const path = Array.from({length: 361}, (_, d) => { const r = radius(d), a = (d - 90) * Math.PI / 180; return `${d ? 'L' : 'M'}${(C + r * Math.cos(a)).toFixed(1)},${(C + r * Math.sin(a)).toFixed(1)}`; }).join('') + 'Z';
    return `<svg class="ml-polar" viewBox="0 0 260 260" role="img" aria-label="Patrón polar ${esc(pattern)}">
      ${[0, -10, -20].map(db => `<circle cx="${C}" cy="${C}" r="${(db - floor) / -floor * R}" class="ml-ring"/><text x="${C + 4}" y="${C - (db - floor) / -floor * R + 11}" class="ml-axis">${db} dB</text>`).join('')}
      ${[0, 45, 90, 135].map(d => { const a = (d - 90) * Math.PI / 180; return `<line x1="${C - R * Math.cos(a)}" y1="${C - R * Math.sin(a)}" x2="${C + R * Math.cos(a)}" y2="${C + R * Math.sin(a)}" class="ml-ring"/>`; }).join('')}
      <path d="${path}" class="ml-shape"/><text x="${C}" y="14" text-anchor="middle" class="ml-axis">0° · frente</text><text x="${C}" y="256" text-anchor="middle" class="ml-axis">180°</text></svg>`;
}
function mlCurveSvg(points) {
    const W = 420, H = 200, L = 34, T = 10, lo = Math.log10(20), hi = Math.log10(20000), top = 15, bottom = -20;
    const x = hz => L + (Math.log10(Math.min(20000, Math.max(20, hz))) - lo) / (hi - lo) * (W - L - 8);
    const y = db => T + (top - Math.max(bottom, Math.min(top, db))) / (top - bottom) * (H - T - 22);
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
    return `<svg class="ml-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de respuesta en frecuencia">
      ${[20, 100, 1000, 10000, 20000].map(f => `<line x1="${x(f)}" x2="${x(f)}" y1="${T}" y2="${H - 22}" class="ml-ring"/><text x="${x(f)}" y="${H - 6}" text-anchor="middle" class="ml-axis">${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'}</text>`).join('')}
      ${[10, 0, -10, -20].map(d => `<line x1="${L}" x2="${W - 8}" y1="${y(d)}" y2="${y(d)}" class="ml-ring${d === 0 ? ' is-zero' : ''}"/><text x="${L - 4}" y="${y(d) + 3}" text-anchor="end" class="ml-axis">${d > 0 ? '+' : ''}${d}</text>`).join('')}
      <text x="4" y="${T + 8}" class="ml-axis">dB</text><path d="${path}" class="ml-line"/>${points.map(p => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="2.5" class="ml-dot"><title>${p[0]} Hz: ${p[1]} dB</title></circle>`).join('')}</svg>`;
}
function mlNew() { mlib.list.unshift({modelo: '', tipo: 'Condensador', patron: 'Cardioide', phantom: true, nuevo: true}); mlib.sel = ''; mlib.edit = true; renderMicLibrary(); }
function mlForm(m) {
    const points = (m.puntos || []).map(p => `${p[0] >= 1000 ? p[0] / 1000 + 'k' : p[0]}:${p[1] > 0 ? '+' : ''}${p[1]}`).join(', ');
    return `<div class="eyebrow">${m.propio ? 'Editar micrófono' : 'Guardar en tu biblioteca'}</div><h2>${esc(m.modelo || 'Micrófono nuevo')}</h2>
      <div class="rp-mic-form">
        <label class="fld">Modelo<input id="mlModel" value="${esc(m.modelo)}" placeholder="MARCA MODELO" ${m.propio ? 'readonly' : ''}></label>
        <label class="fld">Tipo<select id="mlType">${RP_MIC_TYPES.map(k => `<option ${k === m.tipo ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="fld">Patrón<select id="mlPattern">${RP_PATTERNS.map(k => `<option ${k === m.patron ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="chk"><input id="mlPhantom" type="checkbox" ${m.phantom ?? true ? 'checked' : ''}> Necesita phantom 48 V</label>
        <label class="fld">Características (para buscarlo)<input id="mlChars" value="${esc(m.caracteristicas || '')}" placeholder="Ej.: voces, guitarras, brillante, alta presión"></label>
        <label class="fld">Enlace a la ficha del fabricante<input id="mlLink" type="url" value="${esc(m.ficha_url || '')}" placeholder="https://…"></label>
        <label class="fld ml-wide">Puntos de la curva: frecuencia en Hz y nivel en dB (por ejemplo 1000:0 o 1k:0)<textarea id="mlPoints" rows="2" placeholder="20:-10, 50:-3, 100:0, 1k:0, 5k:+4, 10k:+2, 20k:-6">${esc(points)}</textarea></label>
        <label class="fld ml-wide">Notas<textarea id="mlNotes" rows="2" maxlength="600">${esc(m.notas || '')}</textarea></label>
        <div class="row-tight"><button class="btn-primary" onclick="mlSave().catch(report)">Guardar</button><button class="alt" onclick="mlCancel()">Cancelar</button></div></div>`;
}
function mlCancel() { mlib.list = mlib.list.filter(m => !m.nuevo); mlib.edit = false; mlib.sel = mlib.sel || mlib.list[0]?.modelo || ''; renderMicLibrary(); }
async function mlSave() {
    const saved = await api('/api/microfonos', body({modelo: $('mlModel').value, tipo: $('mlType').value, patron: $('mlPattern').value, phantom: $('mlPhantom').checked,
        caracteristicas: $('mlChars').value, ficha_url: $('mlLink').value.trim(), puntos: $('mlPoints').value, notas: $('mlNotes').value}));
    mlib.edit = false; mlib.sel = saved.modelo; mlib.polar = '';
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;   // el plan de grabación lo ve sin recargar
    await openMicLibrary();
    notify(`${saved.modelo} quedó guardado en tu biblioteca.`);
}
async function mlUpload(model, kind, file) {
    if (!file) return;
    let m = mlib.list.find(x => x.modelo === model);
    if (!m.propio) m = await api('/api/microfonos', body({...m}));   // un micrófono conocido pasa a tu biblioteca para guardarle la ficha
    const data = new FormData(); data.append('file', file);
    notify(kind === 'curva' || /\.pdf$/i.test(file.name) ? 'Leyendo la curva…' : 'Guardando la ficha…');
    const response = await fetch(`/api/microfonos/${encodeURIComponent(m.key)}/ficha?tipo=${kind}`, {method: 'POST', body: data});
    const saved = await response.json();
    if (!response.ok) throw Error(saved.error || 'No se pudo guardar el archivo.');
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;
    mlib.sel = saved.modelo; await openMicLibrary();
    notify(saved.lectura ? saved.lectura.mensaje : kind === 'curva' ? 'Curva asociada.' : 'Ficha asociada.');
}
async function mlDelete(key) {
    if (!await appConfirm({title: 'Quitar micrófono', message: '¿Lo quitás de tu biblioteca?', detail: 'Se borran también la ficha y la curva que le asociaste en AudioTaller. Los planes que lo usan conservan el modelo escrito.', confirmLabel: 'Quitar', danger: true})) return;
    await api('/api/microfonos/' + encodeURIComponent(key) + '/borrar', body({}));
    mlib.sel = ''; await openMicLibrary();
}

// La imagen de la ficha con la curva leída encima (para verificar) y los ejes para corregir la escala.
function mlOverlay(m, src, key) {
    const [W, H] = m.tam || [1000, 600], [mx0, my0, mx1, my1] = m.marco || [0, 0, 1, 1], e = m.ejes || {};
    const pts = m.traza.map(([xf, yf]) => `${((mx0 + xf * (mx1 - mx0)) * W).toFixed(1)},${((my0 + yf * (my1 - my0)) * H).toFixed(1)}`).join(' ');
    return `<svg class="ml-overlay" viewBox="0 0 ${W} ${H}" role="img" aria-label="Imagen de la ficha con la curva leída"><image href="${src}" width="${W}" height="${H}"/>
        <rect x="${mx0 * W}" y="${my0 * H}" width="${(mx1 - mx0) * W}" height="${(my1 - my0) * H}" class="ml-frame"/><polyline points="${pts}" class="ml-trace"/></svg>
      <small class="muted">En verde, lo que leyó AudioTaller sobre tu imagen. Si la escala del gráfico es otra, corregila:</small>
      <div class="ml-axes"><label class="fld">Hz desde<input id="mlF0" inputmode="decimal" value="${e.f0 ?? 20}"></label><label class="fld">Hz hasta<input id="mlF1" inputmode="decimal" value="${e.f1 ?? 20000}"></label>
        <label class="fld">dB arriba<input id="mlTop" inputmode="decimal" value="${e.top ?? 10}"></label><label class="fld">dB abajo<input id="mlBottom" inputmode="decimal" value="${e.bottom ?? -20}"></label>
        <button class="mk-btn" onclick="mlAxes(${esc(JSON.stringify(key))}).catch(report)">Recalcular</button></div>`;
}
async function mlAxes(key) {
    const read = id => Number(String($(id).value).replace(',', '.'));
    const saved = await api('/api/microfonos/' + encodeURIComponent(key) + '/ejes', body({f0: read('mlF0'), f1: read('mlF1'), top: read('mlTop'), bottom: read('mlBottom')}));
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;
    mlib.sel = saved.modelo; await openMicLibrary();
    notify('Curva recalculada con los ejes nuevos.');
}
