// Plan de grabación de una canción: planta de salas (SVG), equipos, micrófonos con su técnica, cables automáticos,
// input list, mezclas de auriculares y exportes (PDF, Excel «Hoja de ruta» y sesión del DAW lista para grabar).
// Se abre desde la etapa Grabación de la canción. Se guarda solo (rediseno_datos · plan_grabacion).
const rp = {sid: '', song: null, plan: null, cat: null, sel: null, drag: null, timer: 0, status: '', adding: false, linking: null, micQ: '', micEdit: null, docs: []};
// Pares que se mueven juntos (geometría fija) y los coincidentes (cápsulas en el mismo punto).
const RP_LOCKED = new Set(['xy', 'ms', 'blumlein', 'ortf', 'nos', 'decca', 'doble', 'di_estereo']);
const rpIsDI = key => String(key || '').startsWith('di');   // caja directa mono o estéreo: sin micrófono ni phantom
const RP_COINCIDENT = new Set(['xy', 'ms', 'blumlein']);
const RP_SPACED_MIN = {ab: 40, spaced_oh: 40};   // separación mínima en cm entre cápsulas de un par espaciado
const RP_CM = 2;                                 // 1 unidad de la planta ≈ 2 cm
const RP_RATES = [44100, 48000, 88200, 96000, 176400, 192000];
const RP_ROOM_COLORS = {Sala: '#D9A0C0', Control: '#5AA7FF', 'Aislación': '#FFB547', Otro: '#9AA0A6'};
const rpId = () => Math.random().toString(36).slice(2, 12);

async function openRecordingPlan(sid) {
    rp.sid = sid || currentSong?.id; rp.sel = null; rp.adding = false;
    go('recPlanPane');
    await loadRecordingPlan();
}
async function loadRecordingPlan() {
    if (!rp.cat) rp.cat = await api('/api/plan-grabacion/catalogo');
    const data = await api('/api/plan-grabacion/' + rp.sid);
    rp.song = data.cancion; rp.plan = data.plan || rpDefaultPlan();
    rp.plan.conexiones = rp.plan.conexiones || [];
    rpSnapCoincident();
    rpLoadDocs().catch(() => {});
    paintRecPlan();
}
function rpDefaultPlan() {
    const control = {id: rpId(), nombre: 'Control Room', tipo: 'Control', x: 20, y: 340, w: 960, h: 260, color: RP_ROOM_COLORS.Control, cables: ''};
    const sala = {id: rpId(), nombre: 'Sala', tipo: 'Sala', x: 20, y: 20, w: 960, h: 300, color: RP_ROOM_COLORS.Sala, cables: ''};
    return {titulo: '', fecha: '', estudio: '', frecuencia: 48000, bits: 24, modo: 'overdubs', tempo: 120, notas: '', salas: [sala, control],
        equipos: [{id: rpId(), tipo: 'consola', nombre: 'Consola', x: 400, y: 480, sala: control.id, entradas: '', salida: ''},
            {id: rpId(), tipo: 'pc', nombre: 'Computadora / DAW', x: 680, y: 480, sala: control.id, entradas: '', salida: ''},
            {id: rpId(), tipo: 'patchbay', nombre: 'Patchbay de la sala', x: 500, y: 285, sala: sala.id, entradas: '', salida: ''}],
        fuentes: [], mezclas: [], conexiones: [], pistas_extra: [{nombre: 'Click', salida: 'Control Room'}, {nombre: 'Voz guía', salida: 'Control Room'}]};
}
// ── Guardado automático ──
function rpChanged(repaint = 'all') {
    clearTimeout(rp.timer); rp.status = 'Guardando…'; rpStatus();
    rp.timer = setTimeout(() => rpSaveNow().catch(error => { rp.status = 'No se pudo guardar: ' + error.message; rpStatus(); }), 700);
    if (repaint === 'all') paintRecPlan(); else if (repaint === 'svg') rpPaintSvg();
}
async function rpSaveNow() {
    clearTimeout(rp.timer);
    const result = await api('/api/plan-grabacion/' + rp.sid, body(rp.plan));
    rp.status = '✓ Guardado'; rpStatus();
    return result;
}
function rpStatus() { const box = $('rpStatus'); if (box) box.textContent = rp.status; }
// ── Ayudas ──
const rpRoom = id => rp.plan.salas.find(r => r.id === id);
const rpRoomAt = (x, y) => [...rp.plan.salas].reverse().find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
const rpTech = key => rp.cat.tecnicas[key] || rp.cat.tecnicas.puntual;
const rpLabel = s => [s.fuente || 'Fuente', s.etiqueta && `(${s.etiqueta})`].filter(Boolean).join(' ');
function rpMicInfo(model) { return rp.cat.microfonos[String(model || '').trim().toUpperCase()] || null; }
function rpSorted() { return [...rp.plan.fuentes].sort((a, b) => (a.canal || 9999) - (b.canal || 9999) || a.fuente.localeCompare(b.fuente)); }
function rpNextChannel() { return Math.max(0, ...rp.plan.fuentes.map(s => s.canal || 0)) + 1; }
function rpWarnings() {
    return [...rpSpacingWarnings(), ...rpPairWarnings(), ...rpPhantomWarnings()];
}
function rpPhantomWarnings() {
    return rp.plan.fuentes.filter(s => /cinta/i.test(s.tipo || rpMicInfo(s.mic)?.tipo || '')).map(s => s.phantom
        ? `Canal ${s.canal || '—'}: ${s.mic} es de cinta y está marcado con 48 V. El phantom puede dañarlo.`
        : `No poner phantom power al canal ${s.canal || '—'} (${s.mic}, cinta).`);
}
// Cada micrófono va al patchbay o stagebox de su sala; si no hay, directo a la consola (o la interfaz).
// Lo conectado a mano manda: ese micrófono o equipo ya no lleva el cable automático.
function rpConnections() {
    const gear = rp.plan.equipos, hub = gear.find(e => e.tipo === 'consola') || gear.find(e => e.tipo === 'interfaz');
    const manual = rp.plan.conexiones || [], wired = new Set(manual.map(c => c.desde)), fed = new Set(manual.map(c => c.hasta));
    const lines = rp.plan.fuentes.filter(s => !wired.has(s.id)).map(s => [s, gear.find(e => ['patchbay', 'stagebox'].includes(e.tipo) && e.sala && e.sala === s.sala) || hub]).filter(([, t]) => t);
    const trunks = hub ? gear.filter(e => e !== hub && ['patchbay', 'stagebox'].includes(e.tipo) && !wired.has(e.id) && (lines.some(([, t]) => t === e) || fed.has(e.id))).map(e => [e, hub]) : [];
    const pc = gear.find(e => e.tipo === 'pc');
    const phones = hub ? gear.filter(e => e.tipo === 'auriculares' && !fed.has(e.id)) : [];
    const links = manual.map(c => [rpThing(c.desde), rpGear(c.hasta), c]).filter(([a, b]) => a && b);
    return {lines, trunks, pc: hub && pc && !wired.has(hub.id) ? [hub, pc] : null, hub, phones, links};
}
const rpThing = id => rp.plan.equipos.find(e => e.id === id) || rp.plan.fuentes.find(s => s.id === id);
const rpIsStage = e => (rp.cat.escenario || []).includes(e.tipo);
// ── Pantalla ──
function paintRecPlan() {
    const root = $('recPlanPane'), p = rp.plan, song = rp.song;
    const warnings = rpWarnings();
    root.innerHTML = `<header class="prod-head"><div><div class="eyebrow">Grabación · Plan de grabación</div><h1>${esc(song.titulo)}</h1>
        <p class="muted">${esc([song.artista, 'Planta, microfonía, ruteo y mezclas de auriculares'].filter(Boolean).join(' · '))}</p></div>
        <div class="row-tight rp-export"><button class="mk-btn" onclick="rpDownload('pdf').catch(report)">${PDF_ICON} PDF del plan</button>
          <button class="mk-btn" onclick="rpDownload('excel').catch(report)">Excel (hoja de ruta)</button>
          <select id="rpDaw" aria-label="DAW"><option value="reaper">REAPER (con entradas y envíos)</option><option value="dawproject">Cubase / Studio One / Bitwig (DAWproject)</option><option value="flstudio">FL Studio (plantilla + lista de inserts)</option></select>
          <button class="btn-primary" onclick="rpCreateSession().catch(report)">Crear sesión del DAW</button>
          <button class="link" onclick="rpDownload('daw').catch(report)">o descargarla</button>
          <button class="mk-btn" onclick="rpSaveNow().then(() => openStudios('compat', rp.sid)).catch(report)">Buscar estudio compatible</button></div></header>
      <div class="rp-settings card"><label class="fld">Frecuencia<select onchange="rp.plan.frecuencia=Number(this.value);rpChanged('none')">${RP_RATES.map(r => `<option value="${r}" ${p.frecuencia === r ? 'selected' : ''}>${formatRate(r)}</option>`).join('')}</select></label>
        <label class="fld">Resolución<select onchange="rp.plan.bits=Number(this.value);rpChanged('none')">${[16, 24, 32].map(b => `<option value="${b}" ${p.bits === b ? 'selected' : ''}>${b === 32 ? '32 bits flotante' : b + ' bits'}</option>`).join('')}</select></label>
        <div class="fld"><span>Modo</span><div class="seg">${[['overdubs', 'Por overdubs'], ['simultanea', 'Simultánea']].map(([k, l]) => `<button class="${p.modo === k ? 'is-on' : ''}" onclick="rp.plan.modo='${k}';rpChanged()">${l}</button>`).join('')}</div></div>
        <label class="fld">Tempo (BPM)<input inputmode="decimal" value="${esc(p.tempo)}" onchange="rp.plan.tempo=Number(this.value)||120;rpChanged('none')"></label>
        <label class="fld">Estudio<input value="${esc(p.estudio)}" placeholder="Dónde se graba" onchange="rp.plan.estudio=this.value;rpChanged('none')"></label>
        <label class="fld">Fecha<input type="date" value="${esc(p.fecha)}" onchange="rp.plan.fecha=this.value;rpChanged('none')"></label>
        <span id="rpStatus" class="muted" role="status">${esc(rp.status)}</span></div>
      <div class="rp-layout">
        <section class="card rp-canvas"><div class="rp-tools"><button class="mk-btn" onclick="rpAddRoom()">+ Sala</button>
            <select aria-label="Agregar al escenario" onchange="if(this.value){rpAddGear(this.value);this.value=''}"><option value="">+ Músico o instrumento…</option>${Object.entries(rp.cat.equipos).filter(([k]) => (rp.cat.escenario || []).includes(k)).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
            <select aria-label="Agregar equipo" onchange="if(this.value){rpAddGear(this.value);this.value=''}"><option value="">+ Equipo…</option>${Object.entries(rp.cat.equipos).filter(([k]) => !(rp.cat.escenario || []).includes(k)).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
            <button class="btn-primary" onclick="rp.adding=true;rp.sel=null;paintRecPlan()">+ Fuente con técnica</button>
            <button class="mk-btn" onclick="rpRenumber()" title="Numera los canales por sala, en orden">Renumerar canales</button>
            <button class="mk-btn" onclick="rpTidyCables()" title="Lleva cada patchbay al borde de su sala que da al control y los auriculares a un rincón, para que los cables corran prolijos por el borde">Ordenar cables</button>
            <button class="mk-btn ${rp.linking ? 'is-on' : ''}" onclick="rpToggleLink()" title="Tocá un micrófono o equipo y después el equipo al que va">🔌 ${rp.linking ? 'Elegí el destino…' : 'Conectar a mano'}</button>
            <span class="muted rp-hint">${rp.linking ? (rp.linking.from ? 'Ahora tocá el equipo de destino (patchbay, consola, auriculares…). Esc para cancelar.' : 'Tocá el micrófono o equipo de origen.')
              : 'Arrastrá músicos, instrumentos, equipos y micrófonos. Las salas se mueven desde su barra de título y se agrandan desde la esquina. Los pares estéreo se mueven juntos.'}</span></div>
          <svg id="rpSvg" viewBox="0 0 ${rp.cat.lienzo[0]} ${rp.cat.lienzo[1]}" role="img" aria-label="Planta de la grabación"></svg>
          <div class="rp-legend"><span><i class="lg-mic"></i>Micrófono → patchbay de la sala</span><span><i class="lg-trunk"></i>Multipar del patchbay a la consola</span>
            <span><i class="lg-hp"></i>Envío de auriculares desde la consola (el bus de cada sala, por ejemplo Bus 1-2)</span><span><i class="lg-usb"></i>Consola → computadora</span></div></section>
        <aside class="card rp-inspector" id="rpInspector">${rp.adding ? rpAddForm() : rpInspector()}</aside>
      </div>
      ${warnings.length ? `<div class="rp-warn">${warnings.map(w => `<span class="warn-amber">⚠ ${esc(w)}</span>`).join('')}</div>` : ''}
      <section class="card rp-inputs"><div class="avx-cardhead"><strong>Input list</strong><span class="muted">${countLabel(p.fuentes.length, 'entrada', 'entradas')} · cada fila es un micrófono o una DI</span></div>
        ${p.fuentes.length ? rpTable() : '<p class="muted">Todavía no hay fuentes. Tocá «+ Fuente con técnica».</p>'}</section>
      <div class="rp-bottom"><section class="card">${rpMixes()}</section><section class="card">${rpExtras()}</section></div>
      <section class="card rp-links">${rpLinksCard()}</section>
      <div class="rp-bottom"><section class="card rp-miclib" id="rpMicLib">${rpMicLibrary()}</section><section class="card" id="rpDocs">${rpDocsCard()}</section></div>
      <section class="card"><label class="fld"><span>Notas para el día de grabación</span><textarea rows="3" maxlength="3000" placeholder="Ej.: las mezclas de auriculares se regulan desde los envíos del DAW."
        onchange="rp.plan.notas=this.value;rpChanged('none')">${esc(p.notas)}</textarea></label></section>
      <datalist id="rpMics">${Object.keys(rp.cat.microfonos).map(m => `<option value="${esc(m)}"></option>`).join('')}</datalist>`;
    rpPaintSvg();
    rpBindSvg();
    const micSearch = $('rpMicSearch');
    if (micSearch) micSearch.oninput = () => { rp.micQ = micSearch.value; $('rpMicList').innerHTML = rpMicRows(); };
}
function rpPaintSvg() {
    const svg = $('rpSvg'); if (!svg) return;
    const p = rp.plan, sel = rp.sel || {}, {lines, trunks, pc, phones, links, hub} = rpConnections();
    const from = rp.linking?.from;
    const isSel = (kind, id) => sel.kind === kind && sel.id === id ? ' is-sel' : '', seen = new Set();
    const roomColor = s => rpRoom(s.sala)?.color || '#E5484D';
    const line = (a, b, cls, color = '') => `<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"${color ? ` stroke="${color}"` : ''}/>`;
    svg.innerHTML = `<defs><pattern id="rpGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" class="rp-grid"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#rpGrid)"/>
      ${p.salas.map(r => `<g class="rp-room${isSel('sala', r.id)}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="6" fill="${r.color}" fill-opacity=".16" stroke="${r.color}"/>
        <rect class="rp-room-bar" data-kind="sala" data-id="${r.id}" x="${r.x}" y="${r.y}" width="${r.w}" height="30" rx="6" fill="${r.color}" fill-opacity=".22"><title>Arrastrá desde acá para mover la sala</title></rect>
        <text x="${r.x + 10}" y="${r.y + 20}" class="rp-room-name" fill="${r.color}">${esc(r.nombre.toUpperCase())}</text>
        <rect class="rp-handle" data-kind="resize" data-id="${r.id}" x="${r.x + r.w - 12}" y="${r.y + r.h - 12}" width="12" height="12"/></g>`).join('')}
      ${p.equipos.filter(rpIsStage).sort((a, b) => (b.tipo === 'tarima') - (a.tipo === 'tarima')).map(e => `<g class="rp-stage${isSel('equipo', e.id)}${from === e.id ? ' is-from' : ''}" data-kind="equipo" data-id="${e.id}" transform="translate(${e.x} ${e.y}) rotate(${e.rot || 0})">
          <title>${esc(e.nombre || rp.cat.equipos[e.tipo])}</title>${rpStageIcon(e.tipo, e)}
          ${e.tipo === 'tarima' ? `<rect class="rp-handle" data-kind="gresize" data-id="${e.id}" x="${(e.w || 120) / 2 - 12}" y="${(e.h || 80) / 2 - 12}" width="12" height="12"><title>Arrastrá para cambiar el tamaño</title></rect>` : ''}</g>
        <text x="${e.x}" y="${e.y + (e.tipo === 'tarima' ? (e.h || 80) / 2 - 6 : rpStageSize(e.tipo) + 12)}" text-anchor="middle" class="rp-stage-name">${esc(e.nombre || rp.cat.equipos[e.tipo])}</text>`).join('')}
      ${lines.map(([s, t]) => rpCablePath(s, t, 'rp-cable', roomColor(s))).join('')}
      ${trunks.map(([a, b]) => line(a, b, 'rp-trunk')).join('')}
      ${pc ? line(pc[0], pc[1], 'rp-usb') : ''}
      ${phones.map((e, i) => rpPhonesCable(e, hub, i)).join('')}
      ${links.map(([a, b, c]) => { const route = rpRoute(a, b); const tag = route.at(-2) || a;
        return `<g class="rp-link${isSel('conexion', c.id)}" data-kind="conexion" data-id="${c.id}"><path d="${rpPathD(route)}" class="rp-link-hit"/>
        <path d="${rpPathD(route)}" class="rp-manual${c.tipo === 'Auriculares' ? ' is-hp' : ''}"/>${c.punto ? `<text x="${tag.x}" y="${tag.y - 5}" text-anchor="middle" class="rp-link-tag">${esc(c.punto)}</text>` : ''}</g>`; }).join('')}
      ${rpSpacedDims()}
      ${p.equipos.filter(e => !rpIsStage(e)).map(e => { const label = e.nombre || rp.cat.equipos[e.tipo], w = Math.max(64, label.length * 7 + 18);
        return `<g class="rp-gear rp-${e.tipo}${isSel('equipo', e.id)}${from === e.id ? ' is-from' : ''}" data-kind="equipo" data-id="${e.id}"><rect x="${e.x - w / 2}" y="${e.y - 14}" width="${w}" height="28" rx="6"/>
          <text x="${e.x}" y="${e.y + 4}" text-anchor="middle">${esc(label)}</text></g>`; }).join('')}
      ${p.fuentes.map(s => {
        // El nombre de la fuente va una vez por grupo (par XY, ORTF…); cada micrófono muestra solo su etiqueta.
        const group = rpGroupKey(s), first = !seen.has(group); seen.add(group);
        const members = rpGroup(s), together = RP_COINCIDENT.has(s.tecnica) && members.length > 1 && members.every(m => Math.hypot(m.x - s.x, m.y - s.y) < 3);
        if (together && !first) return '';   // par coincidente: una sola cápsula dibujada con las dos direcciones
        const aims = (together ? members : [s]).map(m => { const a = m.ang * Math.PI / 180; return `<line x1="${s.x}" y1="${s.y}" x2="${s.x + Math.sin(a) * 20}" y2="${s.y - Math.cos(a) * 20}" class="rp-aim"/>`; }).join('');
        const channels = together ? members.map(m => m.canal || '?').join('·') : (s.canal || '?');
        const selected = together ? members.some(m => sel.kind === 'fuente' && sel.id === m.id) : sel.kind === 'fuente' && sel.id === s.id;
        return `<g class="rp-mic${selected ? ' is-sel' : ''}${from === s.id ? ' is-from' : ''}${members.length > 1 && RP_LOCKED.has(s.tecnica) ? ' is-locked' : ''}" data-kind="fuente" data-id="${s.id}"><title>${esc(`${together ? channels : s.canal || '—'} · ${rpLabel(s)} · ${s.mic || 'sin micrófono'} · ${rpTech(s.tecnica).nombre}${members.length > 1 && RP_LOCKED.has(s.tecnica) ? ' · se mueven juntos' : ''}`)}</title>
          <circle cx="${s.x}" cy="${s.y}" r="20" class="rp-hit"/>${aims}<circle cx="${s.x}" cy="${s.y}" r="${together ? 10 : 8}" fill="${roomColor(s)}"/>
          <text x="${s.x}" y="${s.y + 4}" text-anchor="middle" class="rp-ch${together ? ' is-pair' : ''}">${channels}</text></g>`; }).join('')}
      ${rpMicLabels()}`;
}
function rpBindSvg() {
    const svg = $('rpSvg'); if (!svg) return;
    const point = event => { const m = svg.getScreenCTM().inverse(), pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(m); return {x: pt.x, y: pt.y}; };
    svg.onpointerdown = event => {
        const target = event.target.closest('[data-kind]');
        if (rp.linking) { rpLinkPick(target); return; }
        if (!target) { rp.sel = null; rp.adding = false; $('rpInspector').innerHTML = rpInspector(); rpPaintSvg(); return; }
        const kind = target.dataset.kind, id = target.dataset.id, at = point(event);
        if (kind === 'conexion') { rp.sel = {kind, id}; rp.adding = false; $('rpInspector').innerHTML = rpInspector(); rpPaintSvg(); return; }
        const item = kind === 'sala' || kind === 'resize' ? rpRoom(id) : kind === 'equipo' || kind === 'gresize' ? rp.plan.equipos.find(e => e.id === id) : rp.plan.fuentes.find(s => s.id === id);
        if (!item) return;
        // Mover una sala lleva consigo lo que tiene adentro.
        // Un par estéreo de geometría fija (XY, ORTF, M/S…) se mueve entero: no se separan las cápsulas.
        const pair = kind === 'fuente' && RP_LOCKED.has(item.tecnica) ? rpGroup(item).filter(m => m !== item) : [];
        const inside = kind === 'sala' ? [...rp.plan.equipos.filter(e => e.sala === id), ...rp.plan.fuentes.filter(s => s.sala === id)].map(o => [o, o.x, o.y]) : pair.map(o => [o, o.x, o.y]);
        rp.drag = {kind, item, start: at, x: item.x, y: item.y, w: item.w, h: item.h, inside, moved: false};
        svg.setPointerCapture(event.pointerId);
        if (kind === 'gresize') { rp.sel = {kind: 'equipo', id}; rp.adding = false; }
        else if (kind !== 'resize') { rp.sel = {kind, id}; rp.adding = false; }
    };
    svg.onpointermove = event => {
        const d = rp.drag; if (!d) return;
        const at = point(event), dx = at.x - d.start.x, dy = at.y - d.start.y, [W, H] = rp.cat.lienzo;
        if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
        if (d.kind === 'resize') { d.item.w = Math.max(80, Math.min(W - d.item.x, d.w + dx)); d.item.h = Math.max(70, Math.min(H - d.item.y, d.h + dy)); }
        else if (d.kind === 'gresize') {
            // La tarima crece desde el centro; el arrastre se lleva a sus ejes aunque esté girada.
            const a = (d.item.rot || 0) * Math.PI / 180, lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
            d.item.w = Math.round(Math.max(40, Math.min(900, (d.w || 120) + 2 * lx))); d.item.h = Math.round(Math.max(30, Math.min(600, (d.h || 80) + 2 * ly)));
        }
        else {
            d.item.x = Math.max(0, Math.min(W - (d.item.w || 0), d.x + dx)); d.item.y = Math.max(0, Math.min(H - (d.item.h || 0), d.y + dy));
            d.inside.forEach(([o, x, y]) => { o.x = x + (d.item.x - d.x); o.y = y + (d.item.y - d.y); });
        }
        rpPaintSvg();
    };
    svg.onpointerup = () => {
        const d = rp.drag; rp.drag = null; if (!d) return;
        if (d.moved && d.kind !== 'sala' && d.kind !== 'resize' && d.kind !== 'gresize') {
            const room = rpRoomAt(d.item.x, d.item.y);   // al soltar en otra sala, pasa a esa sala (y a su patchbay)
            d.item.sala = room?.id || '';
            d.inside.forEach(([o]) => { o.sala = d.item.sala; });
        }
        $('rpInspector').innerHTML = rp.adding ? rpAddForm() : rpInspector();
        if (d.moved) rpChanged('none');
        if (d.moved && d.kind !== 'sala' && d.kind !== 'resize' && d.kind !== 'gresize') { rpTableRefresh(); rpPaintSvg(); }
    };
}
function rpTableRefresh() { const box = document.querySelector('.rp-inputs'); if (box && rp.plan.fuentes.length) box.querySelector('.rp-table-wrap').outerHTML = rpTable(); }
// ── Inspector del elemento elegido ──
function rpField(label, html) { return `<label class="fld">${label}${html}</label>`; }
function rpInspector() {
    const sel = rp.sel;
    if (!sel) return `<span class="insp-kicker">Inspector</span><p class="muted">Elegí una sala, un equipo o un micrófono en la planta para editarlo.</p>
      <p class="insp-help">Los cables se dibujan solos: cada micrófono va al patchbay o stagebox de su sala; si la sala no tiene, directo a la consola.</p>`;
    if (sel.kind === 'sala') {
        const r = rpRoom(sel.id); if (!r) return '';
        return `<span class="insp-kicker">Sala</span>${rpField('Nombre', `<input value="${esc(r.nombre)}" onchange="rpRoom('${r.id}').nombre=this.value;rpChanged()">`)}
          ${rpField('Tipo', `<select onchange="const x=rpRoom('${r.id}');x.tipo=this.value;x.color=RP_ROOM_COLORS[this.value]||x.color;rpChanged()">${rp.cat.salas.map(t => `<option ${t === r.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
          ${rpField('Color', `<input type="color" value="${esc(r.color)}" onchange="rpRoom('${r.id}').color=this.value;rpChanged()">`)}
          ${rpField('Cables (para la planilla)', `<input value="${esc(r.cables)}" placeholder="Cables rojos" onchange="rpRoom('${r.id}').cables=this.value;rpChanged('none')">`)}
          <button class="trash-permanent" onclick="rpRemove('sala','${r.id}')">Quitar sala</button>`;
    }
    if (sel.kind === 'conexion') return rpLinkInspector(sel.id);
    if (sel.kind === 'equipo') {
        const e = rp.plan.equipos.find(x => x.id === sel.id); if (!e) return '';
        if (rpIsStage(e)) return `<span class="insp-kicker">${esc(rp.cat.equipos[e.tipo])}</span>${rpField('Nombre', `<input value="${esc(e.nombre)}" placeholder="${esc(rp.cat.equipos[e.tipo])}" onchange="rpGear('${e.id}').nombre=this.value;rpChanged()">`)}
          ${rpField('Girar', `<input type="range" min="-180" max="180" step="15" value="${e.rot || 0}" oninput="rpGear('${e.id}').rot=Number(this.value);rpPaintSvg()" onchange="rpChanged('none')">`)}
          <p class="insp-help">Vista desde arriba. Ubicalo donde va a tocar y sumale los micrófonos con «+ Fuente con técnica».</p>
          <button class="trash-permanent" onclick="rpRemove('equipo','${e.id}')">Quitar</button>`;
        return `<span class="insp-kicker">${esc(rp.cat.equipos[e.tipo])}</span>${rpField('Nombre', `<input value="${esc(e.nombre)}" onchange="rpGear('${e.id}').nombre=this.value;rpChanged()">`)}
          ${['consola', 'interfaz', 'stagebox', 'patchbay'].includes(e.tipo) ? rpField('Entradas', `<input value="${esc(e.entradas)}" placeholder="Ej.: 32 preamps" onchange="rpGear('${e.id}').entradas=this.value;rpChanged('none')">`) : ''}
          ${e.tipo === 'auriculares' ? rpField('Salida / bus', `<input value="${esc(e.salida)}" placeholder="Bus 3 y 4" onchange="rpSetPhonesBus('${e.id}',this.value)">`)
            + rpField('Mezcla que escucha', `<select onchange="rpGear('${e.id}').mezcla=this.value;rpSetPhonesBus('${e.id}',rpGear('${e.id}').salida)"><option value="">—</option>${rp.plan.mezclas.map(m => `<option value="${m.id}" ${m.id === e.mezcla ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select>`) : ''}
          ${rpLinksOf(e.id)}
          <button class="trash-permanent" onclick="rpRemove('equipo','${e.id}')">Quitar</button>`;
    }
    const s = rp.plan.fuentes.find(x => x.id === sel.id); if (!s) return '';
    const tech = rpTech(s.tecnica), members = rpGroup(s), locked = members.length > 1 && RP_LOCKED.has(s.tecnica);
    const spaced = RP_SPACED_MIN[s.tecnica] && members.length > 1 ? rpDistanceCm(members[0], members[1]) : null;
    return `<span class="insp-kicker">Micrófono · canal ${locked ? members.map(m => m.canal || '—').join(' y ') : s.canal || '—'}</span><h3 class="rp-insp-title">${esc(locked ? `${s.fuente || 'Fuente'} · ${tech.nombre}` : rpLabel(s))}</h3>
      ${locked ? rpField('Girar el par (las cápsulas no se separan)', `<input type="range" min="-180" max="180" step="5" value="${Math.round(rpGroupAngle(members))}" oninput="rpRotateGroup('${s.id}',Number(this.value))" onchange="rpChanged('none')">`)
        : rpField('Ángulo (hacia dónde apunta)', `<input type="range" min="-180" max="180" step="5" value="${s.ang}" oninput="rpSource('${s.id}').ang=Number(this.value);rpPaintSvg()" onchange="rpChanged('none')">`)}
      ${locked ? `<p class="insp-help">🔒 ${esc(tech.nombre)}: ${RP_COINCIDENT.has(s.tecnica) ? 'las dos cápsulas van en el mismo punto' : 'la separación y el ángulo son fijos'}; se mueven y giran juntas.</p>` : ''}
      ${spaced !== null ? `<p class="insp-help ${spaced < RP_SPACED_MIN[s.tecnica] ? 'warn-amber' : ''}">Separación entre cápsulas: <b>${spaced} cm</b> (mínimo recomendado ${RP_SPACED_MIN[s.tecnica]} cm; regla 3:1 respecto de la distancia a la fuente).</p>` : ''}
      <p class="insp-help"><b>${esc(tech.nombre)}</b>${tech.patron && tech.patron !== '—' ? ' · ' + esc(tech.patron) : ''}<br>${esc(tech.desc)}</p>
      ${rpIsDI(s.tecnica) ? "" : members.length > 1 ? rpMemberMics(members) : rpMicCard(s.mic)}
      ${rpLinksOf(s.id)}
      <p class="insp-help">Micrófono, canal, 48 V y notas se editan en la input list.</p>
      <button class="trash-permanent" onclick="${locked ? `rpRemoveGroup('${s.id}')` : `rpRemove('fuente','${s.id}')`}">${locked ? 'Quitar el par' : 'Quitar micrófono'}</button>`;
}
const rpGear = id => rp.plan.equipos.find(e => e.id === id);
const rpSource = id => rp.plan.fuentes.find(s => s.id === id);
function rpAddForm() {
    const rooms = rp.plan.salas.filter(r => r.tipo !== 'Control').concat(rp.plan.salas.filter(r => r.tipo === 'Control'));
    return `<span class="insp-kicker">Nueva fuente</span>
      ${rpField('Fuente / instrumento', `<input id="rpNewSource" placeholder="Voz, guitarra acústica, batería…" ${stdAttrs('instrumento')}>`)}
      ${rpField('Técnica de microfonía', `<select id="rpNewTech" onchange="$('rpTechHelp').textContent=rpTech(this.value).desc;$('rpNewMics').innerHTML=rpNewMicFields(this.value)">${Object.entries(rp.cat.tecnicas).map(([k, t]) => `<option value="${k}">${esc(t.nombre)} · ${t.mics.length} ${t.mics.length === 1 ? 'mic' : 'mics'}</option>`).join('')}</select>`)}
      <p class="insp-help" id="rpTechHelp">${esc(rpTech('puntual').desc)}</p>
      <div id="rpNewMics">${rpNewMicFields('puntual')}</div>
      ${rpField('Sala', `<select id="rpNewRoom">${rooms.map(r => `<option value="${r.id}">${esc(r.nombre)}</option>`).join('')}</select>`)}
      ${rpField('Primer canal', `<input id="rpNewCh" inputmode="numeric" value="${rpNextChannel()}">`)}
      <div class="row-tight"><button class="btn-primary" onclick="rpAddSource()">Agregar</button><button class="alt" onclick="rp.adding=false;paintRecPlan()">Cancelar</button></div>`;
}
function rpAddSource() {
    const name = $('rpNewSource').value.trim(), key = $('rpNewTech').value, tech = rpTech(key), model = ($('rpNewMic')?.value || '').trim().toUpperCase();
    // Cada cápsula puede llevar otro modelo (si no hay dos iguales); vacío = igual al primero.
    const models = tech.mics.map((_, i) => ((i && $('rpNewMic' + i)?.value.trim()) || model).toUpperCase());
    if (!name) { $('rpNewSource').focus(); return; }
    const room = rpRoom($('rpNewRoom').value) || rp.plan.salas[0];
    const used = rp.plan.fuentes.filter(s => s.sala === room?.id).length;
    const slot = Math.floor(used / 2), cx = room ? room.x + 120 + (slot % 4) * Math.max(120, (room.w - 200) / 3) : 500, cy = room ? room.y + 90 + Math.floor(slot / 4) * 90 : 300;
    let channel = Number($('rpNewCh').value) || rpNextChannel();
    const group = tech.mics.length > 1 ? rpId() : '';
    tech.mics.forEach((m, i) => {
        const info = rpMicInfo(models[i]);
        // dx/dy en cm; en la planta 1 unidad ≈ 2 cm. Los coincidentes (XY, M/S, Blumlein) van en el mismo punto;
        // los demás respetan su separación real, con un mínimo para que se vean los dos micrófonos.
        const spread = RP_COINCIDENT.has(key) ? 0 : m.dx === 0 && tech.mics.length > 1 ? (i - (tech.mics.length - 1) / 2) * 30 : Math.sign(m.dx) * Math.max(Math.abs(m.dx) / RP_CM, RP_LOCKED.has(key) ? 5 : 18);
        rp.plan.fuentes.push({id: rpId(), grupo: group, canal: channel++, fuente: stdNormalize('instrumento', name), etiqueta: m.et, tecnica: key,
            mic: rpIsDI(key) ? '' : models[i], tipo: rpIsDI(key) ? 'DI' : info?.tipo || '', patron: info?.patron || tech.patron, phantom: rpIsDI(key) ? false : info ? info.phantom : true,
            patchbay: '', preamp: '', sala: room?.id || '', x: Math.round(cx + spread), y: Math.round(cy + (RP_COINCIDENT.has(key) ? 0 : m.dy / RP_CM)), ang: m.ang, aporta: '', notas: ''});
    });
    if (!rpIsDI(key)) [...new Set(models)].filter(x => x && !rpMicInfo(x)).forEach(x => rpRememberMic(x, {}));
    if (!rpIsDI(key) && new Set(models.filter(Boolean)).size > 1 && key !== 'doble') notify('Micrófonos distintos en el par: lo ideal es un par igual. Quedó la alerta en el plan.');
    rp.adding = false; rp.sel = null;
    rpChanged();
}
function rpAddRoom() {
    const n = rp.plan.salas.length;
    rp.plan.salas.push({id: rpId(), nombre: 'Aislación ' + n, tipo: 'Aislación', x: 650, y: 30 + (n % 3) * 190, w: 320, h: 170, color: RP_ROOM_COLORS['Aislación'], cables: ''});
    rp.sel = {kind: 'sala', id: rp.plan.salas.at(-1).id}; rpChanged();
}
function rpAddGear(kind) {
    // Músicos e instrumentos van a la sala de toma; los equipos de la cadena, al control.
    const stage = (rp.cat.escenario || []).includes(kind);
    const room = stage ? rp.plan.salas.find(r => r.tipo === 'Sala') || rp.plan.salas.find(r => r.tipo !== 'Control') || rp.plan.salas[0]
        : rp.plan.salas.find(r => r.tipo === 'Control') || rp.plan.salas[0];
    const count = rp.plan.equipos.filter(e => e.sala === room?.id).length;
    const x = room ? Math.min(room.x + room.w - 60, room.x + 90 + (count % 5) * 150) : 500, y = room ? Math.min(room.y + room.h - 50, room.y + (stage ? 110 : 60) + Math.floor(count / 5) * 120) : 300;
    rp.plan.equipos.push({id: rpId(), tipo: kind, nombre: stage ? '' : rp.cat.equipos[kind], x, y, sala: rpRoomAt(x, y)?.id || '', entradas: '', salida: '', rot: 0, mezcla: ''});
    rp.sel = {kind: 'equipo', id: rp.plan.equipos.at(-1).id}; rpChanged();
}
function rpRemove(kind, id) {
    if (kind === 'sala') { rp.plan.salas = rp.plan.salas.filter(r => r.id !== id); rp.plan.equipos.forEach(e => { if (e.sala === id) e.sala = ''; }); rp.plan.fuentes.forEach(s => { if (s.sala === id) s.sala = ''; }); }
    if (kind === 'equipo') rp.plan.equipos = rp.plan.equipos.filter(e => e.id !== id);
    if (kind === 'fuente') { rp.plan.fuentes = rp.plan.fuentes.filter(s => s.id !== id); rp.plan.mezclas.forEach(m => { m.envios = m.envios.filter(x => x !== id); }); }
    if (kind === 'conexion') rp.plan.conexiones = rp.plan.conexiones.filter(c => c.id !== id);
    rp.plan.conexiones = (rp.plan.conexiones || []).filter(c => rpThing(c.desde) && rpGear(c.hasta));
    rp.sel = null; rpChanged();
}
function rpRenumber() {
    const order = rp.plan.salas.map(r => r.id);
    [...rp.plan.fuentes].sort((a, b) => (order.indexOf(a.sala) + 1 || 99) - (order.indexOf(b.sala) + 1 || 99) || (a.canal || 999) - (b.canal || 999))
        .forEach((s, i) => { s.canal = i + 1; if (!s.patchbay || /^\d+$/.test(s.patchbay)) s.patchbay = String(i + 1); });
    rpChanged();
}
// ── Input list ──
function rpTable() {
    const rooms = rp.plan.salas, cell = (s, field, html) => `<td>${html}</td>`;
    const inp = (s, f, extra = '') => `<input value="${esc(s[f] ?? '')}" data-rp="${s.id}" data-f="${f}" ${extra}>`;
    return `<div class="rp-table-wrap"><table class="mk-table rp-table"><thead><tr><th>Canal</th><th>Fuente</th><th>Etiq.</th><th>Técnica</th><th>Micrófono</th><th>Tipo</th><th>48 V</th><th>Sala</th><th>Patch</th><th>Lo aporta</th><th>Notas / ubicación</th><th></th></tr></thead><tbody>
      ${rpSorted().map(s => `<tr class="${rp.sel?.id === s.id ? 'is-sel' : ''}">
        ${cell(s, 'canal', inp(s, 'canal', 'inputmode="numeric" class="rp-num"'))}${cell(s, 'fuente', inp(s, 'fuente', stdAttrs('instrumento')))}${cell(s, 'etiqueta', inp(s, 'etiqueta', 'class="rp-num"'))}
        <td><select data-rp="${s.id}" data-f="tecnica">${Object.entries(rp.cat.tecnicas).map(([k, t]) => `<option value="${k}" ${k === s.tecnica ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></td>
        ${cell(s, 'mic', inp(s, 'mic', 'list="rpMics"'))}${cell(s, 'tipo', inp(s, 'tipo', 'list="rpTypes"'))}
        <td><input type="checkbox" data-rp="${s.id}" data-f="phantom" ${s.phantom ? 'checked' : ''} aria-label="Phantom 48 V"></td>
        <td><select data-rp="${s.id}" data-f="sala"><option value="">—</option>${rooms.map(r => `<option value="${r.id}" ${r.id === s.sala ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></td>
        ${cell(s, 'patchbay', inp(s, 'patchbay', 'class="rp-num"'))}
        <td><select data-rp="${s.id}" data-f="aporta">${['', 'Estudio', 'Productor'].map(o => `<option value="${o}" ${o === s.aporta ? 'selected' : ''}>${o || '—'}</option>`).join('')}</select></td>
        ${cell(s, 'notas', inp(s, 'notas', 'placeholder="Ej.: al traste 12"'))}
        <td><button class="link" onclick="rpRemove('fuente','${s.id}')" aria-label="Quitar">✕</button></td></tr>`).join('')}</tbody></table>
      <datalist id="rpTypes">${['Condensador', 'Dinámico', 'Cinta', 'Condensador (válvulas)', 'DI'].map(t => `<option value="${t}"></option>`).join('')}</datalist></div>`;
}
document.addEventListener('change', event => {
    const el = event.target; if (!el.dataset?.rp) return;
    const s = rpSource(el.dataset.rp); if (!s) return;
    const f = el.dataset.f;
    s[f] = el.type === 'checkbox' ? el.checked : f === 'canal' ? Math.max(0, parseInt(el.value, 10) || 0) : el.value;
    if (f === 'mic') {   // al elegir un modelo conocido se completan tipo, patrón y 48 V
        s.mic = el.value.trim().toUpperCase(); const info = rpMicInfo(s.mic);
        if (info) { s.tipo = info.tipo; s.patron = info.patron; s.phantom = info.phantom; }
        else if (s.mic) rpRememberMic(s.mic, {tipo: s.tipo, patron: s.patron, phantom: s.phantom});
    }
    rpChanged(['mic', 'phantom', 'tipo', 'sala', 'canal'].includes(f) ? 'all' : 'svg');
});
// ── Mezclas de auriculares y pistas extra ──
function rpMixes() {
    const p = rp.plan, rows = [...p.pistas_extra.map(t => ({id: /clic/i.test(t.nombre) ? 'click' : /gu/i.test(t.nombre) ? 'guia' : '', label: t.nombre})).filter(x => x.id), ...rpSorted().map(s => ({id: s.id, label: `${s.canal || '—'} · ${rpLabel(s)}${s.mic ? ' · ' + s.mic : ''}`}))];
    return `<div class="avx-cardhead"><strong>Mezclas de auriculares</strong><span class="muted">Qué escucha cada músico. En REAPER quedan como envíos pre-fader a su salida.</span></div>
      ${p.mezclas.length ? `<div class="rp-table-wrap"><table class="mk-table rp-mix"><thead><tr><th>Envío</th>${p.mezclas.map((m, i) => `<th><input value="${esc(m.nombre)}" onchange="rp.plan.mezclas[${i}].nombre=this.value;rpChanged('none')" aria-label="Nombre de la mezcla">
          <input value="${esc(m.salida)}" placeholder="Salida: Bus 3 y 4" onchange="rp.plan.mezclas[${i}].salida=this.value;rpChanged('none')" aria-label="Salida"><button class="link" onclick="rp.plan.mezclas.splice(${i},1);rpChanged()">Quitar</button></th>`).join('')}</tr></thead>
        <tbody>${rows.map(r => `<tr><td>${esc(r.label)}</td>${p.mezclas.map((m, i) => `<td class="center"><input type="checkbox" ${m.envios.includes(r.id) ? 'checked' : ''} onchange="rpMixToggle(${i},'${r.id}',this.checked)" aria-label="Enviar ${esc(r.label)} a ${esc(m.nombre)}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin mezclas todavía.</p>'}
      <button class="mk-btn" onclick="rpAddMix()">+ Mezcla de auriculares</button>`;
}
function rpAddMix() {
    const n = rp.plan.mezclas.length + 1, out = 3 + (n - 1) * 2;
    rp.plan.mezclas.push({id: rpId(), nombre: 'Músico ' + n, salida: `Bus ${out} y ${out + 1}`, envios: ['click']});
    rpChanged();
}
function rpMixToggle(i, id, on) { const m = rp.plan.mezclas[i]; m.envios = on ? [...new Set([...m.envios, id])] : m.envios.filter(x => x !== id); rpChanged('none'); }
function rpExtras() {
    return `<div class="avx-cardhead"><strong>Pistas del DAW sin micrófono</strong><span class="muted">Click, voz guía, pistas de referencia.</span></div>
      ${rp.plan.pistas_extra.map((t, i) => `<div class="row-tight rp-extra"><input value="${esc(t.nombre)}" onchange="rp.plan.pistas_extra[${i}].nombre=this.value;rpChanged()" aria-label="Pista">
        <input value="${esc(t.salida)}" placeholder="Salida" onchange="rp.plan.pistas_extra[${i}].salida=this.value;rpChanged('none')" aria-label="Salida">
        <button class="link" onclick="rp.plan.pistas_extra.splice(${i},1);rpChanged()">Quitar</button></div>`).join('')}
      <button class="mk-btn" onclick="rp.plan.pistas_extra.push({nombre:'Referencia',salida:'Control Room'});rpChanged()">+ Pista</button>`;
}
// ── Exportes ──
async function rpDownload(kind) {
    await rpSaveNow();
    const daw = $('rpDaw').value, title = rp.song.titulo;
    const map = {pdf: [`/api/plan-grabacion/${rp.sid}/pdf`, `Plan de grabación - ${title}.pdf`], excel: [`/api/plan-grabacion/${rp.sid}/excel`, `Hoja de ruta - ${title}.xlsx`],
        daw: [`/api/plan-grabacion/${rp.sid}/daw/${daw}`, daw === 'flstudio' ? `${title} - Grabación (FL Studio).txt` : `${title} - Grabación.${daw === 'reaper' ? 'rpp' : 'dawproject'}`]};
    const [url, name] = map[kind];
    const check = await fetch(url, {method: 'HEAD'}).catch(() => null);
    if (check && !check.ok) { const r = await fetch(url); throw Error((await r.json().catch(() => ({}))).error || 'No se pudo exportar.'); }
    const link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
}
async function rpCreateSession() {
    await rpSaveNow();
    const daw = $('rpDaw').value;
    const result = await api(`/api/plan-grabacion/${rp.sid}/crear-sesion`, body({daw}));
    notify(`Sesión «${result.nombre}» creada en la etapa Grabación${daw === 'reaper' ? ' con las entradas y los envíos a auriculares asignados' : daw === 'flstudio' ? ' desde una plantilla de FL Studio, con la lista de inserts al lado (… - pistas.txt)' : ': asigná las entradas en el DAW'}.`);
}
