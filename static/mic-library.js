// Mediateca › Micrófonos: los micrófonos conocidos y los del productor, con foto, ficha técnica, curvas de respuesta
// (una o varias: frente y atrás, con filtro, efecto de proximidad) y el patrón polar.
// «Tuyo» quiere decir que lo tenés en el estudio; guardar la ficha de un micrófono no lo hace tuyo.
const mlib = {list: [], q: '', type: '', mine: false, sel: '', edit: false, polar: '', curve: 0};
const ML_TYPES = [['', 'Todos'], ['Dinámico', 'Dinámicos'], ['Condensador', 'Condensadores'], ['válvulas', 'Válvulas'], ['Cinta', 'Cinta']];
// Ganancia según el ángulo de cada patrón (modelo teórico de primer orden).
const ML_PATTERNS = {
    'Omnidireccional': c => 1, 'Semicardioide': c => 0.7 + 0.3 * c, 'Cardioide': c => 0.5 + 0.5 * c,
    'Supercardioide': c => 0.37 + 0.63 * c, 'Hipercardioide': c => 0.25 + 0.75 * c, 'Figura 8': c => c,
};
const ML_COLORS = ['#2FD8BF', '#FFB547', '#9B8CFF', '#FF6B8B', '#5AA7FF', '#5ED17E', '#F5F5F7', '#E5484D'];
const ML_DASH = ['', '6 4', '2 3', '10 4 2 4', '', '6 4', '2 3', ''];

function catViewSeg() {
    return `<div class="seg" role="radiogroup" aria-label="Sección del catálogo">${[['', 'Audios'], ['mics', 'Biblioteca de micrófonos']].map(([k, l]) =>
        `<button role="radio" aria-checked="${(cat.view || '') === k}" class="${(cat.view || '') === k ? 'is-on' : ''}" onclick="cat.view='${k}';${k ? 'openMicLibrary().catch(report)' : 'paintCatalog()'}">${l}</button>`).join('')}</div>`;
}
async function openMicLibrary() {
    cat.view = 'mics';
    mlib.list = await api('/api/microfonos');
    if (!mlib.sel || !mlib.list.some(m => m.modelo === mlib.sel)) mlib.sel = mlib.list.find(m => m.tengo)?.modelo || mlib.list.find(m => m.propio)?.modelo || mlib.list[0]?.modelo || '';
    renderMicLibrary();
}
const mlKey = model => String(model).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const mlHz = hz => hz >= 1000 ? +(hz / 1000).toFixed(2) + 'k' : String(+(+hz).toFixed(1));
const mlPointsText = points => (points || []).map(p => `${mlHz(p[0])}:${p[1] > 0 ? '+' : ''}${+(+p[1]).toFixed(1)}`).join(', ');
const mlCurves = m => m.curvas?.length ? m.curvas : m.puntos?.length ? [{nombre: 'Respuesta', puntos: m.puntos}] : [];
function mlVisible() {
    const words = mlib.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return mlib.list.filter(m => (!mlib.mine || m.tengo) && (!mlib.type || String(m.tipo).toLowerCase().includes(mlib.type.toLowerCase()))
        && words.every(w => [m.modelo, m.tipo, m.patron, m.caracteristicas, m.notas, m.phantom ? '48v phantom' : 'sin phantom'].join(' ').toLowerCase().includes(w)));
}
function renderMicLibrary() {
    const root = $('catalogPane'), list = mlVisible(), mic = mlib.list.find(m => m.modelo === mlib.sel);
    const keepFocus = document.activeElement?.id === 'mlQ';
    root.innerHTML = `
      <header class="mk-head"><h1>Mediateca</h1><p class="muted">Biblioteca de micrófonos · ${countLabel(mlib.list.length, 'micrófono', 'micrófonos')} · ${countLabel(mlib.list.filter(m => m.tengo).length, 'tuyo', 'tuyos')}</p></header>
      <div class="mk-tools">${catViewSeg()}<label class="mk-search"><input id="mlQ" type="search" placeholder="Buscar por modelo o característica: «cinta», «válvulas», «figura 8», «voz»…" value="${esc(mlib.q)}"></label>
        <button class="mk-pill ${mlib.mine ? 'is-on' : ''}" onclick="mlib.mine=!mlib.mine;renderMicLibrary()" title="Los que tenés en tu estudio">Solo los que tengo</button>
        <button class="mk-pill" onclick="mlNew()">+ Agregar micrófono</button></div>
      <div class="mk-chips">${ML_TYPES.map(([k, l]) => `<button class="mk-chip ${mlib.type === k ? 'is-on' : ''}" onclick="mlib.type='${k}';renderMicLibrary()">${l} <span>${mlib.list.filter(m => !k || String(m.tipo).toLowerCase().includes(k.toLowerCase())).length}</span></button>`).join('')}</div>
      <div class="ml-layout">
        <nav class="ml-list card" aria-label="Micrófonos">${list.map(m => `<button class="ml-item ${m.modelo === mlib.sel ? 'is-on' : ''}" onclick="mlib.sel=${esc(JSON.stringify(m.modelo))};mlib.edit=false;mlib.polar='';mlib.curve=0;renderMicLibrary()">
            ${m.foto ? `<img class="ml-thumb" src="/api/microfonos/${esc(m.key)}/ficha?tipo=foto" alt="">` : '<span class="ml-thumb ml-thumb-empty" aria-hidden="true">🎙</span>'}
            <span><b>${esc(m.modelo)}</b><small class="muted">${esc([m.tipo, m.patron].filter(Boolean).join(' · ') || 'Sin datos')}</small></span>
            <span class="ml-badges">${m.tengo ? '<span class="chip">Tuyo</span>' : ''}${m.archivo ? '<span title="Tiene ficha">📄</span>' : ''}${m.curva || m.puntos?.length ? '<span title="Tiene curva">〰</span>' : ''}</span></button>`).join('')
          || '<p class="muted">Ningún micrófono coincide.</p>'}</nav>
        <section class="card ml-detail" id="mlDetail">${mic ? (mlib.edit ? mlForm(mic) : mlDetail(mic)) : '<p class="muted">Elegí un micrófono de la lista.</p>'}</section>
      </div>`;
    const q = $('mlQ');
    q.oninput = () => { mlib.q = q.value; const pos = q.selectionStart; renderMicLibrary(); $('mlQ').focus(); $('mlQ').setSelectionRange(pos, pos); };
    if (keepFocus) q.focus();
    if (mic && !mlib.edit) mlBindDetail(mic);
}
function mlDetail(m) {
    const key = m.key || mlKey(m.modelo);
    const patterns = /multi/i.test(m.patron) ? ['Cardioide', 'Omnidireccional', 'Figura 8', 'Hipercardioide'] : [Object.keys(ML_PATTERNS).find(p => String(m.patron).toLowerCase().startsWith(p.toLowerCase().slice(0, 6))) || ''];
    const polar = mlib.polar && patterns.includes(mlib.polar) ? mlib.polar : patterns[0];
    const curveFile = m.curva ? `/api/microfonos/${esc(key)}/ficha?tipo=curva` : '';
    const curves = mlCurves(m), view = curveFile && curves.length ? (m.vista || 'ambas') : curveFile ? 'imagen' : 'curva';
    const image = curveFile && view !== 'curva' ? (m.curva_auto && m.traza && view === 'ambas' ? mlOverlay(m, curveFile, key)
        : /\.pdf$/i.test(m.curva) ? `<a class="btn-link" href="${curveFile}" target="_blank" rel="noopener noreferrer">Ver la curva (PDF) ↗</a>`
        : `<div class="ml-zoom" data-zoom="${curveFile}"><img class="ml-curve-img" src="${curveFile}" alt="Curva de respuesta de ${esc(m.modelo)}"></div>`) : '';
    return `<div class="ml-head">${m.foto ? `<div class="ml-photo ml-zoom" data-zoom="/api/microfonos/${esc(key)}/ficha?tipo=foto"><img src="/api/microfonos/${esc(key)}/ficha?tipo=foto" alt="Foto del ${esc(m.modelo)}"></div>` : ''}
        <div class="ml-head-text"><div class="eyebrow">${m.tengo ? 'Lo tenés en tu estudio' : m.propio ? 'En tu biblioteca' : 'Micrófono conocido'}</div><h2>${esc(m.modelo)}</h2>
        <p class="muted">${esc([m.tipo, m.patron, m.phantom ? 'necesita phantom 48 V' : 'sin phantom 48 V'].filter(Boolean).join(' · '))}</p>
        ${/cinta/i.test(m.tipo || '') && !/activa/i.test(m.tipo || '') ? '<p class="warn-amber">⚠ Cinta pasiva: no le pongas phantom power, puede dañarse.</p>' : ''}
        ${m.caracteristicas ? `<p>${esc(m.caracteristicas)}</p>` : ''}${m.notas ? `<p class="muted">${esc(m.notas)}</p>` : ''}
        <label class="chk ml-own"><input type="checkbox" ${m.tengo ? 'checked' : ''} onchange="mlOwn(${esc(JSON.stringify(m.modelo))}, this.checked).catch(report)"> Lo tengo en mi estudio</label></div>
        <div class="row-tight ml-actions"><button class="mk-btn" onclick="mlib.edit=true;renderMicLibrary()">${m.propio ? 'Editar' : 'Completar y guardar'}</button>
          ${m.propio ? `<button class="link menu-danger" onclick="mlDelete(${esc(JSON.stringify(key))}).catch(report)">Quitar</button>` : ''}</div></div>
      <div class="ml-grid">
        <div class="ml-box"><div class="section-head"><h3>Patrón polar</h3>${patterns.length > 1 ? `<div class="seg">${patterns.map(p => `<button class="${p === polar ? 'is-on' : ''}" onclick="mlib.polar='${p}';renderMicLibrary()">${p}</button>`).join('')}</div>` : ''}</div>
          ${polar ? mlPolarSvg(polar) : '<p class="muted">Cargá el patrón del micrófono para verlo.</p>'}
          <small class="muted">${polar ? `${esc(polar)} teórico (rechazo en dB). En la práctica cambia con la frecuencia: mirá la ficha del fabricante.` : ''}</small></div>
        <div class="ml-box"><div class="section-head"><h3>Curva de respuesta</h3>
            ${curveFile && curves.length ? `<div class="seg ml-view" role="radiogroup" aria-label="Qué mostrar">${[['imagen', 'Solo imagen'], ['ambas', 'Imagen y curva'], ['curva', 'Solo curva']].map(([k, l]) =>
              `<button role="radio" aria-checked="${view === k}" class="${view === k ? 'is-on' : ''}" onclick="mlView(${esc(JSON.stringify(m.modelo))},'${k}').catch(report)">${l}</button>`).join('')}</div>` : ''}</div>
          ${view !== 'imagen' && curves.length ? mlCurveSvg(curves) : ''}
          ${image}
          ${m.curva && m.curva_auto === false ? '<p class="muted">No se pudo leer la curva con seguridad (puede tener varias curvas superpuestas): se conserva la imagen real. Si querés, cargá cada curva a mano en «Editar».</p>' : ''}
          ${!curves.length && !curveFile ? `<p class="muted">Todavía no tiene curva. Subí la imagen o el PDF del manual (AudioTaller la lee sola), traela de la página del fabricante o copiá los puntos en «${m.propio ? 'Editar' : 'Completar'}».</p>` : ''}</div>
      </div>
      <div class="ml-box ml-drop" id="mlDrop"><div class="section-head"><h3>Ficha técnica y foto</h3></div>
        <div class="row-tight ml-files">${m.ficha_url ? `<a class="btn-link" href="${esc(m.ficha_url)}" target="_blank" rel="noopener noreferrer">Página del fabricante ↗</a>` : ''}
          ${m.archivo ? `<a class="btn-link" href="/api/microfonos/${esc(key)}/ficha" target="_blank" rel="noopener noreferrer">Abrir la ficha guardada</a>` : ''}
          <a class="btn-link" href="${esc(rpMicSearchUrl(m.modelo))}" target="_blank" rel="noopener noreferrer">Buscar la ficha en la web ↗</a></div>
        <div class="row-tight"><label class="mk-btn ml-upload">${m.archivo ? 'Reemplazar ficha' : 'Asociar ficha (PDF o imagen)'}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden onchange="mlUpload(${esc(JSON.stringify(m.modelo))},'ficha',this.files[0]).catch(report)"></label>
          <label class="mk-btn ml-upload">${m.curva ? 'Reemplazar curva' : 'Subir curva (imagen o PDF)'}<input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" hidden onchange="mlUpload(${esc(JSON.stringify(m.modelo))},'curva',this.files[0]).catch(report)"></label>
          <label class="mk-btn ml-upload">${m.foto ? 'Cambiar foto' : 'Agregar foto'}<input type="file" accept=".png,.jpg,.jpeg,.webp" hidden onchange="mlUpload(${esc(JSON.stringify(m.modelo))},'foto',this.files[0]).catch(report)"></label>
          <button class="mk-btn" onclick="mlFromWeb(${esc(JSON.stringify(m.modelo))}).catch(report)" title="Pegá el enlace de la página del micrófono (fabricante o tienda): AudioTaller busca la curva y la foto entre sus imágenes">Traer de la página del fabricante</button></div>
        <p class="ml-drop-hint">Arrastrá acá la ficha (PDF), la imagen de la curva o una foto del micrófono.</p>
        <p class="muted">Se guarda una copia dentro de AudioTaller; el archivo que elegís no se mueve ni se modifica. Si la ficha es un PDF con foto, la foto se toma sola.</p></div>`;
}
// Lupa: al pasar el mouse sobre la imagen de la curva o la foto se ve ampliada.
function mlBindDetail(m) {
    document.querySelectorAll('#mlDetail .ml-zoom').forEach(box => {
        const lens = document.createElement('div'); lens.className = 'ml-lens'; box.append(lens);
        box.onmousemove = event => {
            const r = box.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top, z = 2.6;
            lens.style.cssText = `display:block;left:${x - 80}px;top:${y - 80}px;background-image:url("${box.dataset.zoom}");background-size:${r.width * z}px ${r.height * z}px;background-position:${-x * z + 80}px ${-y * z + 80}px`;
        };
        box.onmouseleave = () => { lens.style.display = 'none'; };
    });
    const drop = $('mlDrop');
    if (!drop) return;
    drop.ondragover = event => { if (event.dataTransfer?.types?.includes('Files')) { event.preventDefault(); drop.classList.add('is-dragging'); } };
    drop.ondragleave = () => drop.classList.remove('is-dragging');
    drop.ondrop = async event => {
        event.preventDefault(); drop.classList.remove('is-dragging');
        const file = event.dataTransfer.files[0];
        if (!file) return;
        let kind = /\.pdf$/i.test(file.name) ? 'ficha' : '';
        if (!kind) {
            const choice = await appPrompt({title: '¿Qué es esta imagen?', message: `«${file.name}»: escribí «curva» si es el gráfico de respuesta o «foto» si es la foto del micrófono.`, value: /curv|resp|freq|frec/i.test(file.name) ? 'curva' : 'foto'});
            if (!choice) return;
            kind = /curv/i.test(choice) ? 'curva' : /foto|phot/i.test(choice) ? 'foto' : 'ficha';
        }
        mlUpload(m.modelo, kind, file).catch(report);
    };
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
// Una o varias curvas en el mismo gráfico, cada una con su color y su trazo, y la leyenda abajo.
function mlCurveSvg(curves) {
    if (Array.isArray(curves) && Array.isArray(curves[0])) curves = [{nombre: 'Respuesta', puntos: curves}];
    const all = curves.flatMap(c => c.puntos.map(p => p[1]));
    const W = 420, H = 200, L = 34, T = 10, lo = Math.log10(20), hi = Math.log10(20000);
    const top = Math.max(15, Math.ceil(Math.max(...all) / 5) * 5), bottom = Math.min(-20, Math.floor(Math.min(...all) / 5) * 5);
    const x = hz => L + (Math.log10(Math.min(20000, Math.max(20, hz))) - lo) / (hi - lo) * (W - L - 8);
    const y = db => T + (top - Math.max(bottom, Math.min(top, db))) / (top - bottom) * (H - T - 22);
    const ticks = []; for (let d = Math.ceil(top / 10) * 10; d >= bottom; d -= 10) ticks.push(d);
    return `<svg class="ml-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de respuesta en frecuencia">
      ${[20, 100, 1000, 10000, 20000].map(f => `<line x1="${x(f)}" x2="${x(f)}" y1="${T}" y2="${H - 22}" class="ml-ring"/><text x="${x(f)}" y="${H - 6}" text-anchor="middle" class="ml-axis">${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'}</text>`).join('')}
      ${ticks.map(d => `<line x1="${L}" x2="${W - 8}" y1="${y(d)}" y2="${y(d)}" class="ml-ring${d === 0 ? ' is-zero' : ''}"/><text x="${L - 4}" y="${y(d) + 3}" text-anchor="end" class="ml-axis">${d > 0 ? '+' : ''}${d}</text>`).join('')}
      <text x="4" y="${T + 8}" class="ml-axis">dB</text>
      ${curves.map((c, i) => `<path d="${c.puntos.map((p, j) => `${j ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="${ML_COLORS[i % 8]}" stroke-width="2" ${ML_DASH[i % 8] ? `stroke-dasharray="${ML_DASH[i % 8]}"` : ''}><title>${esc(c.nombre)}</title></path>`).join('')}</svg>
      ${curves.length > 1 ? `<div class="ml-legend">${curves.map((c, i) => `<span><i style="--c:${ML_COLORS[i % 8]}" class="${ML_DASH[i % 8] ? 'dash' : ''}"></i>${esc(c.nombre)}</span>`).join('')}</div>` : ''}`;
}
function mlNew() { mlib.list.unshift({modelo: '', tipo: 'Condensador', patron: 'Cardioide', phantom: true, nuevo: true, tengo: true}); mlib.sel = ''; mlib.edit = true; renderMicLibrary(); }
function mlForm(m) {
    const curves = mlCurves(m).length ? mlCurves(m) : [{nombre: 'Respuesta', puntos: []}];
    return `<div class="eyebrow">${m.propio ? 'Editar micrófono' : 'Guardar en tu biblioteca'}</div><h2>${esc(m.modelo || 'Micrófono nuevo')}</h2>
      <div class="rp-mic-form">
        <label class="fld">Modelo<input id="mlModel" value="${esc(m.modelo)}" placeholder="MARCA MODELO" ${m.propio ? 'readonly' : ''}></label>
        <label class="fld">Tipo<select id="mlType">${RP_MIC_TYPES.map(k => `<option ${k === m.tipo ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="fld">Patrón<select id="mlPattern">${RP_PATTERNS.map(k => `<option ${k === m.patron ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="chk"><input id="mlPhantom" type="checkbox" ${m.phantom ?? true ? 'checked' : ''}> Necesita phantom 48 V</label>
        <label class="chk"><input id="mlOwnForm" type="checkbox" ${m.tengo ? 'checked' : ''}> Lo tengo en mi estudio</label>
        <label class="fld">Características (para buscarlo)<input id="mlChars" value="${esc(m.caracteristicas || '')}" placeholder="Ej.: voces, guitarras, brillante, alta presión"></label>
        <label class="fld">Página del fabricante o de la tienda<input id="mlLink" type="url" value="${esc(m.ficha_url || '')}" placeholder="https://…"></label>
        <div class="fld ml-wide"><span>Curvas: frecuencia en Hz y nivel en dB (por ejemplo «1000:0» o «1k:0»). Una por cada gráfico de la ficha: frente y atrás, con filtro, efecto de proximidad…</span>
          <div id="mlCurvesForm">${curves.map((c, i) => mlCurveRow(c, i)).join('')}</div>
          <button type="button" class="link" onclick="mlCurveAdd()">+ Agregar otra curva</button></div>
        <label class="fld ml-wide">Notas<textarea id="mlNotes" rows="2" maxlength="600">${esc(m.notas || '')}</textarea></label>
        <div class="row-tight"><button class="btn-primary" onclick="mlSave().catch(report)">Guardar</button><button class="alt" onclick="mlCancel()">Cancelar</button></div></div>`;
}
function mlCurveRow(c, i) {
    return `<div class="ml-curve-row" data-curve="${i}"><input class="ml-curve-name" value="${esc(c.nombre || '')}" placeholder="Nombre: Frente, Atrás, Con filtro 160 Hz…" aria-label="Nombre de la curva">
      <textarea class="ml-curve-points" rows="2" placeholder="20:-10, 50:-3, 100:0, 1k:0, 5k:+4, 10k:+2, 20k:-6" aria-label="Puntos de la curva">${esc(mlPointsText(c.puntos))}</textarea>
      <button type="button" class="avx-x" aria-label="Quitar curva" onclick="this.closest('.ml-curve-row').remove()">✕</button></div>`;
}
function mlCurveAdd() {
    const box = $('mlCurvesForm');
    box.insertAdjacentHTML('beforeend', mlCurveRow({nombre: ['Atrás', 'Con filtro', 'Efecto de proximidad'][box.children.length - 1] || '', puntos: []}, box.children.length));
}
function mlCancel() { mlib.list = mlib.list.filter(m => !m.nuevo); mlib.edit = false; mlib.sel = mlib.sel || mlib.list[0]?.modelo || ''; renderMicLibrary(); }
async function mlSave() {
    const curvas = [...document.querySelectorAll('#mlCurvesForm .ml-curve-row')].map(r => ({nombre: r.querySelector('.ml-curve-name').value, puntos: r.querySelector('.ml-curve-points').value}));
    const saved = await api('/api/microfonos', body({modelo: $('mlModel').value, tipo: $('mlType').value, patron: $('mlPattern').value, phantom: $('mlPhantom').checked,
        tengo: $('mlOwnForm').checked, caracteristicas: $('mlChars').value, ficha_url: $('mlLink').value.trim(), curvas, notas: $('mlNotes').value}));
    mlib.edit = false; mlib.sel = saved.modelo; mlib.polar = '';
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;   // el plan de grabación lo ve sin recargar
    await openMicLibrary();
    notify(`${saved.modelo} quedó guardado en tu biblioteca.`);
}
// Un micrófono conocido pasa a tu biblioteca la primera vez que le guardás algo (ficha, foto, «lo tengo»).
async function mlEnsure(model) {
    const m = mlib.list.find(x => x.modelo === model);
    return m.propio ? m : api('/api/microfonos', body({...m, tengo: false}));
}
async function mlOwn(model, value) {
    const m = await mlEnsure(model);
    await api(`/api/microfonos/${encodeURIComponent(m.key)}/opciones`, body({tengo: value}));
    mlib.sel = model; await openMicLibrary();
    notify(value ? `${model}: marcado como tuyo.` : `${model}: ya no figura como tuyo.`);
}
async function mlView(model, vista) {
    const m = await mlEnsure(model);
    await api(`/api/microfonos/${encodeURIComponent(m.key)}/opciones`, body({vista}));
    mlib.sel = model; await openMicLibrary();
}
async function mlUpload(model, kind, file) {
    if (!file) return;
    const m = await mlEnsure(model);
    const data = new FormData(); data.append('file', file);
    notify(kind === 'foto' ? 'Guardando la foto…' : kind === 'curva' || /\.pdf$/i.test(file.name) ? 'Leyendo la curva…' : 'Guardando la ficha…');
    const response = await fetch(`/api/microfonos/${encodeURIComponent(m.key)}/ficha?tipo=${kind}`, {method: 'POST', body: data});
    const saved = await response.json();
    if (!response.ok) throw Error(saved.error || 'No se pudo guardar el archivo.');
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;
    mlib.sel = saved.modelo; await openMicLibrary();
    notify(saved.lectura ? saved.lectura.mensaje : {curva: 'Curva asociada.', foto: 'Foto guardada.'}[kind] || 'Ficha asociada.');
}
async function mlFromWeb(model) {
    const current = mlib.list.find(x => x.modelo === model);
    const url = await appPrompt({title: 'Traer de la página del fabricante', message: 'Pegá el enlace de la página del micrófono (fabricante o tienda). AudioTaller revisa sus imágenes, lee la curva y toma la foto.',
        value: current?.ficha_url || '', placeholder: 'https://…'});
    if (!url) return;
    const m = await mlEnsure(model);
    notify('Revisando la página…');
    const saved = await api(`/api/microfonos/${encodeURIComponent(m.key)}/desde-web`, body({url}));
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;
    mlib.sel = saved.modelo; await openMicLibrary();
    appAlert({title: saved.lectura.ok ? 'Curva traída' : 'Sin curva legible', message: saved.lectura.mensaje});
}
async function mlDelete(key) {
    if (!await appConfirm({title: 'Quitar micrófono', message: '¿Lo quitás de tu biblioteca?', detail: 'Lo podés recuperar con Ctrl+Z. Los planes que lo usan conservan el modelo escrito.', confirmLabel: 'Quitar', danger: true})) return;
    await api('/api/microfonos/' + encodeURIComponent(key) + '/borrar', body({}));
    mlib.sel = ''; await openMicLibrary();
}

// La imagen de la ficha con las curvas leídas encima (para verificar) y los ejes de cada una para corregir la escala.
function mlOverlay(m, src, key) {
    const [W, H] = m.tam || [1000, 600], curves = mlCurves(m).filter(c => c.traza);
    const list = curves.length ? curves : [{nombre: 'Respuesta', traza: m.traza, marco: m.marco, ejes: m.ejes}];
    const index = Math.min(mlib.curve || 0, list.length - 1), e = list[index].ejes || m.ejes || {};
    const line = (c, i) => { const [mx0, my0, mx1, my1] = c.marco || m.marco || [0, 0, 1, 1];
        return `<polyline points="${c.traza.map(([xf, yf]) => `${((mx0 + xf * (mx1 - mx0)) * W).toFixed(1)},${((my0 + yf * (my1 - my0)) * H).toFixed(1)}`).join(' ')}" class="ml-trace" style="stroke:${ML_COLORS[i % 8]}"/>`; };
    return `<div class="ml-zoom" data-zoom="${src}"><svg class="ml-overlay" viewBox="0 0 ${W} ${H}" role="img" aria-label="Imagen de la ficha con la curva leída"><image href="${src}" width="${W}" height="${H}"/>
        ${list.map((c, i) => { const [mx0, my0, mx1, my1] = c.marco || [0, 0, 1, 1]; return `<rect x="${mx0 * W}" y="${my0 * H}" width="${(mx1 - mx0) * W}" height="${(my1 - my0) * H}" class="ml-frame"/>`; }).join('')}
        ${list.map(line).join('')}</svg></div>
      <small class="muted">En color, lo que leyó AudioTaller sobre tu imagen. Si la escala del gráfico es otra, corregila${list.length > 1 ? ' (cada gráfico tiene la suya)' : ''}:</small>
      ${list.length > 1 ? `<div class="seg">${list.map((c, i) => `<button class="${i === index ? 'is-on' : ''}" onclick="mlib.curve=${i};renderMicLibrary()">${esc(c.nombre)}</button>`).join('')}</div>` : ''}
      <div class="ml-axes"><label class="fld">Hz desde<input id="mlF0" inputmode="decimal" value="${e.f0 ?? 20}"></label><label class="fld">Hz hasta<input id="mlF1" inputmode="decimal" value="${e.f1 ?? 20000}"></label>
        <label class="fld">dB arriba<input id="mlTop" inputmode="decimal" value="${e.top ?? 10}"></label><label class="fld">dB abajo<input id="mlBottom" inputmode="decimal" value="${e.bottom ?? -20}"></label>
        <button class="mk-btn" onclick="mlAxes(${esc(JSON.stringify(key))}, ${index}).catch(report)">Recalcular</button></div>`;
}
async function mlAxes(key, curva = 0) {
    const read = id => Number(String($(id).value).replace(',', '.'));
    const saved = await api('/api/microfonos/' + encodeURIComponent(key) + '/ejes', body({curva, f0: read('mlF0'), f1: read('mlF1'), top: read('mlTop'), bottom: read('mlBottom')}));
    if (typeof rp !== 'undefined' && rp.cat) rp.cat.microfonos[saved.modelo] = saved;
    mlib.sel = saved.modelo; await openMicLibrary();
    notify('Curva recalculada con los ejes nuevos.');
}
