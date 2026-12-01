// Plan de grabación · herramientas: escenario ilustrado (vista desde arriba), pares estéreo que se mueven juntos,
// distancia de los pares espaciados, conexiones hechas a mano, biblioteca de micrófonos propios y fichas/rider.
// Usa el estado `rp` y las funciones de recording-plan.js (se carga después).

// ── Escenario: dibujos propios, simples, vistos desde arriba. El frente (hacia donde mira el músico) es arriba. ──
const RP_STAGE_SIZE = {bateria: 56, piano: 62, tarima: 44, tecladista: 34, piano_vertical: 26, amp_bajo: 26, chelista: 26, contrabajista: 26, percusionista: 26};
const rpStageSize = kind => RP_STAGE_SIZE[kind] || 22;
function rpPerson(x = 0, y = 0) {
    return `<ellipse cx="${x}" cy="${y}" rx="17" ry="8" class="rp-ill-body"/><circle cx="${x}" cy="${y}" r="7.5" class="rp-ill-head"/>`;
}
function rpStageIcon(kind, e = {}) {
    const drum = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" class="rp-ill-drum"/><circle cx="${x}" cy="${y}" r="${r - 2.5}" class="rp-ill-head-drum"/>`;
    const cymbal = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" class="rp-ill-metal"/><circle cx="${x}" cy="${y}" r="2" class="rp-ill-line"/>`;
    const keys = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="rp-ill-keys"/>` +
        Array.from({length: Math.floor(w / 6)}, (_, i) => `<line x1="${x + 6 + i * 6}" y1="${y}" x2="${x + 6 + i * 6}" y2="${y + h}" class="rp-ill-line"/>`).join('');
    switch (kind) {
        case 'bateria': return `<rect x="-15" y="-26" width="30" height="22" rx="4" class="rp-ill-drum"/>${drum(-11, -36, 8)}${drum(11, -36, 8)}${drum(32, 6, 12)}${drum(-22, 6, 10)}
            ${cymbal(-42, -6, 12)}${cymbal(-34, -40, 15)}${cymbal(40, -28, 17)}<circle cx="0" cy="22" r="8" class="rp-ill-wood"/>${rpPerson(0, 26)}`;
        case 'piano': return `<path d="M-40 34 L40 34 L40 -8 C40 -44 14 -62 -8 -62 L-40 -62 Z" class="rp-ill-wood"/><path d="M-34 26 L34 26 L34 -8 C34 -38 12 -54 -8 -54 L-34 -54 Z" class="rp-ill-inner"/>
            ${keys(-40, 34, 80, 9)}<rect x="-16" y="48" width="32" height="9" rx="2" class="rp-ill-wood"/>`;
        case 'piano_vertical': return `<rect x="-40" y="-16" width="80" height="22" rx="2" class="rp-ill-wood"/>${keys(-38, 6, 76, 7)}<rect x="-15" y="18" width="30" height="8" rx="2" class="rp-ill-wood"/>`;
        case 'teclado': return `<line x1="-36" y1="-10" x2="36" y2="10" class="rp-ill-stand"/><line x1="-36" y1="10" x2="36" y2="-10" class="rp-ill-stand"/>${keys(-44, -7, 88, 14)}`;
        case 'tecladista': return `<line x1="-36" y1="-22" x2="36" y2="-6" class="rp-ill-stand"/><line x1="-36" y1="-6" x2="36" y2="-22" class="rp-ill-stand"/>${keys(-44, -21, 88, 14)}${rpPerson(0, 10)}`;
        case 'amplificador': return `<rect x="-22" y="-13" width="44" height="26" rx="3" class="rp-ill-amp"/><rect x="-19" y="-13" width="38" height="6" rx="1" class="rp-ill-grille"/><text x="0" y="8" text-anchor="middle" class="rp-ill-text">GTR</text>`;
        case 'amp_bajo': return `<rect x="-24" y="-22" width="48" height="44" rx="3" class="rp-ill-amp"/><rect x="-21" y="-22" width="42" height="7" rx="1" class="rp-ill-grille"/><text x="0" y="10" text-anchor="middle" class="rp-ill-text">BASS</text>`;
        case 'monitor_piso': return `<path d="M-20 -9 L20 -9 L14 10 L-14 10 Z" class="rp-ill-amp"/><line x1="-16" y1="-6" x2="16" y2="-6" class="rp-ill-grille-line"/>`;
        case 'cantante': return `${rpPerson()}<line x1="0" y1="-24" x2="0" y2="-11" class="rp-ill-stand"/><circle cx="0" cy="-25" r="3.5" class="rp-ill-metal"/>`;
        case 'guitarrista': return `${rpPerson()}<line x1="-30" y1="-14" x2="2" y2="-9" class="rp-ill-neck"/><ellipse cx="8" cy="-8" rx="10" ry="7" class="rp-ill-wood"/><circle cx="8" cy="-8" r="2.4" class="rp-ill-line"/>`;
        case 'bajista': return `${rpPerson()}<line x1="-38" y1="-15" x2="2" y2="-9" class="rp-ill-neck"/><ellipse cx="9" cy="-8" rx="11" ry="7.5" class="rp-ill-wood"/>`;
        // Cuerdas frotadas: el violín y la viola apoyados en el hombro izquierdo; chelo y contrabajo delante, parados en el piso.
        case 'violinista': return `${rpPerson()}<line x1="-6" y1="-4" x2="-24" y2="-22" class="rp-ill-neck"/><ellipse cx="-9" cy="-6" rx="8" ry="4.5" transform="rotate(45 -9 -6)" class="rp-ill-wood"/><line x1="-26" y1="-4" x2="6" y2="-16" class="rp-ill-bow"/>`;
        case 'violista': return `${rpPerson()}<line x1="-6" y1="-4" x2="-27" y2="-25" class="rp-ill-neck"/><ellipse cx="-10" cy="-7" rx="10" ry="5.5" transform="rotate(45 -10 -7)" class="rp-ill-wood"/><line x1="-28" y1="-4" x2="6" y2="-18" class="rp-ill-bow"/>`;
        case 'chelista': return `<rect x="-11" y="2" width="22" height="16" rx="4" class="rp-ill-wood-chair"/>${rpPerson(0, 8)}<ellipse cx="0" cy="-12" rx="10" ry="12" class="rp-ill-wood"/><line x1="0" y1="-24" x2="0" y2="-34" class="rp-ill-neck"/><line x1="-20" y1="-10" x2="18" y2="-14" class="rp-ill-bow"/>`;
        case 'contrabajista': return `${rpPerson(0, 10)}<ellipse cx="0" cy="-14" rx="13" ry="16" class="rp-ill-wood"/><line x1="0" y1="-30" x2="0" y2="-44" class="rp-ill-neck"/>`;
        // Vientos: el instrumento sale hacia adelante (arriba) desde la boca.
        case 'trompetista': return `${rpPerson()}<line x1="0" y1="-8" x2="0" y2="-28" class="rp-ill-brass-line"/><circle cx="0" cy="-30" r="5" class="rp-ill-metal"/>`;
        case 'trombonista': return `${rpPerson()}<rect x="-4" y="-48" width="8" height="40" rx="2" class="rp-ill-slide"/><circle cx="7" cy="-26" r="6" class="rp-ill-metal"/>`;
        case 'saxofonista': return `${rpPerson()}<path d="M0 -8 C 2 -16, 10 -16, 10 -22" class="rp-ill-brass-line"/><circle cx="10" cy="-24" r="5" class="rp-ill-metal"/>`;
        case 'flautista': return `${rpPerson()}<line x1="-4" y1="-9" x2="30" y2="-12" class="rp-ill-brass-line"/>`;
        case 'clarinetista': return `${rpPerson()}<line x1="0" y1="-8" x2="0" y2="-28" class="rp-ill-reed"/><circle cx="0" cy="-29" r="3.5" class="rp-ill-reed-bell"/>`;
        case 'percusionista': return `${rpPerson(0, 10)}${drum(-12, -14, 10)}${drum(12, -14, 10)}`;
        case 'atril': return `<rect x="-15" y="-3" width="30" height="5" rx="1" class="rp-ill-amp"/><circle cx="0" cy="6" r="2.5" class="rp-ill-stand-dot"/>`;
        case 'silla': return `<rect x="-10" y="-9" width="20" height="20" rx="4" class="rp-ill-wood"/><rect x="-10" y="9" width="20" height="4" rx="2" class="rp-ill-amp"/>`;
        case 'tarima': { const w = e.w || 120, h = e.h || 80; return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4" class="rp-ill-riser"/>`; }
        default: return rpPerson();
    }
}

// ── Pares estéreo ──
const rpGroupKey = s => s.grupo || `${s.fuente}|${s.tecnica}|${s.sala}`;
const rpGroup = s => rp.plan.fuentes.filter(x => rpGroupKey(x) === rpGroupKey(s));
const rpDistanceCm = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y) * RP_CM);
function rpSnapCoincident() {
    // Planes viejos dibujaban XY/M-S con las cápsulas separadas para que se vieran: ahora van en el mismo punto.
    const done = new Set();
    for (const s of rp.plan.fuentes) {
        if (!RP_COINCIDENT.has(s.tecnica) || done.has(rpGroupKey(s))) continue;
        done.add(rpGroupKey(s));
        const members = rpGroup(s);
        if (members.length > 1 && members.every(m => Math.hypot(m.x - s.x, m.y - s.y) < 70)) members.forEach(m => { m.x = s.x; m.y = s.y; });
    }
}
function rpGroupAngle(members) { return members.reduce((sum, m) => sum + m.ang, 0) / members.length; }
function rpRotateGroup(id, value) {
    const members = rpGroup(rpSource(id)), delta = value - rpGroupAngle(members);
    const cx = members.reduce((s, m) => s + m.x, 0) / members.length, cy = members.reduce((s, m) => s + m.y, 0) / members.length;
    const a = delta * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    members.forEach(m => {
        const dx = m.x - cx, dy = m.y - cy;
        m.x = Math.round((cx + dx * cos - dy * sin) * 10) / 10; m.y = Math.round((cy + dx * sin + dy * cos) * 10) / 10;
        m.ang = Math.round(m.ang + delta);
    });
    rpPaintSvg();
}
function rpRemoveGroup(id) {
    const ids = new Set(rpGroup(rpSource(id)).map(m => m.id));
    rp.plan.fuentes = rp.plan.fuentes.filter(s => !ids.has(s.id));
    rp.plan.mezclas.forEach(m => { m.envios = m.envios.filter(x => !ids.has(x)); });
    rp.plan.conexiones = rp.plan.conexiones.filter(c => !ids.has(c.desde));
    rp.sel = null; rpChanged();
}
function rpSpacedPairs() {
    const seen = new Set(), pairs = [];
    for (const s of rp.plan.fuentes) {
        if (!RP_SPACED_MIN[s.tecnica] || seen.has(rpGroupKey(s))) continue;
        seen.add(rpGroupKey(s));
        const members = rpGroup(s);
        if (members.length > 1) pairs.push([members[0], members[1], RP_SPACED_MIN[s.tecnica]]);
    }
    return pairs;
}
function rpSpacedDims() {
    return rpSpacedPairs().map(([a, b, min]) => {
        const cm = rpDistanceCm(a, b), bad = cm < min;
        return `<g class="rp-dim${bad ? ' is-bad' : ''}"><line x1="${a.x}" y1="${a.y + 30}" x2="${b.x}" y2="${b.y + 30}"/><line x1="${a.x}" y1="${a.y + 24}" x2="${a.x}" y2="${a.y + 36}"/><line x1="${b.x}" y1="${b.y + 24}" x2="${b.x}" y2="${b.y + 36}"/>
          <text x="${(a.x + b.x) / 2}" y="${(a.y + b.y) / 2 + 44}" text-anchor="middle">${cm} cm${bad ? ` · mín. ${min}` : ''}</text></g>`;
    }).join('');
}
function rpSpacingWarnings() {
    return rpSpacedPairs().filter(([a, b, min]) => rpDistanceCm(a, b) < min)
        .map(([a, b, min]) => `${a.fuente || 'Par'} (${rpTech(a.tecnica).nombre}): las cápsulas están a ${rpDistanceCm(a, b)} cm. Separalas al menos ${min} cm (regla 3:1).`);
}

// ── Conexiones a mano ──
const rpName = x => !x ? '—' : 'fuente' in x ? `${x.canal ? x.canal + ' · ' : ''}${rpLabel(x)}${x.mic ? ' (' + x.mic + ')' : ''}` : x.nombre || rp.cat.equipos[x.tipo];
function rpToggleLink() { rp.linking = rp.linking ? null : {from: null}; rp.sel = null; paintRecPlan(); }
function rpLinkPick(target) {
    const kind = target?.dataset.kind, id = target?.dataset.id;
    if (!rp.linking.from) {
        if (kind !== 'fuente' && kind !== 'equipo') return;
        if (kind === 'equipo' && rpIsStage(rpGear(id))) { notify('Conectá micrófonos y equipos: los músicos e instrumentos son solo dibujo.'); return; }
        rp.linking.from = id; paintRecPlan(); return;
    }
    if (kind !== 'equipo' || id === rp.linking.from || rpIsStage(rpGear(id))) { notify('Tocá el equipo de destino: patchbay, stagebox, consola, interfaz, computadora o auriculares.'); return; }
    const link = rpAddLink(rp.linking.from, id);
    rp.linking = null; rp.sel = {kind: 'conexion', id: link.id}; rpChanged();
}
function rpAddLink(from, to) {
    const a = rpThing(from), b = rpGear(to);
    // Un micrófono va a un solo lugar: la conexión nueva reemplaza a la anterior.
    if ('fuente' in a) rp.plan.conexiones = rp.plan.conexiones.filter(c => c.desde !== from);
    const same = rp.plan.conexiones.find(c => c.desde === from && c.hasta === to);
    if (same) return same;
    const tipo = 'fuente' in a ? 'Señal' : b.tipo === 'auriculares' ? 'Auriculares' : b.tipo === 'pc' ? 'Digital' : 'Línea';
    const link = {id: rpId(), desde: from, hasta: to, tipo, punto: 'fuente' in a ? (['patchbay', 'stagebox'].includes(b.tipo) ? a.patchbay || '' : a.preamp || '') : b.tipo === 'auriculares' ? b.salida || '' : '', nota: ''};
    rp.plan.conexiones.push(link);
    return link;
}
function rpSetLink(id, field, value) {
    const c = rp.plan.conexiones.find(x => x.id === id); if (!c) return;
    c[field] = value;
    if (field === 'hasta' || field === 'punto') {
        const a = rpThing(c.desde), b = rpGear(c.hasta);
        // El punto de la conexión completa la planilla: patch del micrófono, entrada del preamp o bus de auriculares.
        if (a && b && 'fuente' in a && ['patchbay', 'stagebox'].includes(b.tipo)) a.patchbay = c.punto;
        else if (a && b && 'fuente' in a) a.preamp = c.punto;
        if (b?.tipo === 'auriculares') return rpSetPhonesBus(b.id, c.punto);
    }
    rpChanged();
}
function rpSetPhonesBus(gearId, bus) {
    const g = rpGear(gearId); if (!g) return;
    g.salida = bus || '';
    // El bus de los auriculares pasa a su mezcla: Excel (hoja DAW) y la sesión de REAPER usan esa salida.
    const mix = rp.plan.mezclas.find(m => m.id === g.mezcla);
    if (mix && bus) mix.salida = bus;
    rp.plan.conexiones.filter(c => c.hasta === gearId).forEach(c => { c.punto = g.salida; });
    rpChanged();
}
function rpLinkInspector(id) {
    const c = rp.plan.conexiones.find(x => x.id === id); if (!c) return '';
    const a = rpThing(c.desde), b = rpGear(c.hasta);
    const pointLabel = b?.tipo === 'auriculares' ? 'Bus o salida de auriculares' : ['patchbay', 'stagebox'].includes(b?.tipo) ? 'Punto del patchbay' : b?.tipo === 'pc' ? 'Puerto' : 'Entrada / canal';
    return `<span class="insp-kicker">Conexión a mano</span><h3 class="rp-insp-title">${esc(rpName(a))} → ${esc(rpName(b))}</h3>
      ${rpField('Hacia', `<select onchange="rpSetLink('${c.id}','hasta',this.value)">${rp.plan.equipos.filter(e => !rpIsStage(e) && e.id !== c.desde).map(e => `<option value="${e.id}" ${e.id === c.hasta ? 'selected' : ''}>${esc(rpName(e))}</option>`).join('')}</select>`)}
      ${rpField('Tipo', `<select onchange="rpSetLink('${c.id}','tipo',this.value)">${(rp.cat.conexiones || ['Señal']).map(k => `<option ${k === c.tipo ? 'selected' : ''}>${k}</option>`).join('')}</select>`)}
      ${rpField(pointLabel, `<input value="${esc(c.punto)}" placeholder="${b?.tipo === 'auriculares' ? 'Bus 3 y 4' : 'Ej.: 12'}" onchange="rpSetLink('${c.id}','punto',this.value)">`)}
      ${rpField('Nota', `<input value="${esc(c.nota)}" placeholder="Ej.: cable largo de 10 m" onchange="rpSetLink('${c.id}','nota',this.value)">`)}
      <p class="insp-help">Lo que conectás a mano reemplaza al cable automático y pasa a la hoja «Conexiones» del Excel.${b?.tipo === 'auriculares' ? ' El bus pasa a la mezcla de auriculares y a la sesión de REAPER.' : ''}</p>
      <button class="trash-permanent" onclick="rpRemove('conexion','${c.id}')">Quitar conexión</button>`;
}
function rpLinksOf(id) {
    const mine = rp.plan.conexiones.filter(c => c.desde === id || c.hasta === id);
    const options = rp.plan.equipos.filter(e => !rpIsStage(e) && e.id !== id);
    return `<div class="rp-links-of"><span class="insp-kicker">Conexiones a mano</span>
      ${mine.map(c => `<button class="link" onclick="rp.sel={kind:'conexion',id:'${c.id}'};$('rpInspector').innerHTML=rpInspector();rpPaintSvg()">${esc(c.desde === id ? '→ ' + rpName(rpGear(c.hasta)) : '← ' + rpName(rpThing(c.desde)))}${c.punto ? ' · ' + esc(c.punto) : ''}</button>`).join('') || '<small class="muted">Usa el cable automático.</small>'}
      ${options.length ? `<select aria-label="Conectar a" onchange="if(this.value){const l=rpAddLink('${id}',this.value);rp.sel={kind:'conexion',id:l.id};rpChanged()}"><option value="">Conectar a…</option>${options.map(e => `<option value="${e.id}">${esc(rpName(e))}</option>`).join('')}</select>` : ''}</div>`;
}
function rpLinksCard() {
    const {lines, trunks, pc, phones, links, hub} = rpConnections();
    const rows = [...lines.map(([s, t]) => [rpName(s), rpName(t), 'Señal', s.patchbay || '', '']), ...trunks.map(([a, b]) => [rpName(a), rpName(b), 'Línea', '', '']),
        ...(pc ? [[rpName(pc[0]), rpName(pc[1]), 'Digital', '', '']] : []), ...phones.map(e => [rpName(hub), rpName(e), 'Auriculares', e.salida || '', '']),
        ...links.map(([a, b, c]) => [rpName(a), rpName(b), c.tipo, c.punto, c.id])];
    return `<div class="avx-cardhead"><strong>Conexiones</strong><span class="muted">Las automáticas salen de la sala de cada micrófono. Si en el estudio va distinto, usá «🔌 Conectar a mano»: la tuya manda y pasa al Excel; el bus de auriculares pasa a la mezcla.</span></div>
      ${rows.length ? `<div class="rp-table-wrap"><table class="mk-table rp-conn"><thead><tr><th>Desde</th><th>Hacia</th><th>Tipo</th><th>Punto / bus</th><th>Origen</th><th></th></tr></thead><tbody>
        ${rows.map(([a, b, k, point, id]) => `<tr class="${id && rp.sel?.id === id ? 'is-sel' : ''}"><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(k)}</td><td class="mono">${esc(point || '—')}</td>
          <td>${id ? '<span class="chip">A mano</span>' : '<span class="muted">Automática</span>'}</td><td>${id ? `<button class="link" onclick="rpRemove('conexion','${id}')" aria-label="Quitar">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">Agregá una consola o interfaz y micrófonos para ver las conexiones.</p>'}`;
}
document.addEventListener('keydown', event => { if (event.key === 'Escape' && rp.linking) { rp.linking = null; paintRecPlan(); } });

// ── Biblioteca de micrófonos propios ──
const RP_MIC_TYPES = ['Dinámico', 'Condensador', 'Condensador (válvulas)', 'Cinta', 'Cinta activa', 'Otro'];
const RP_PATTERNS = ['Cardioide', 'Supercardioide', 'Hipercardioide', 'Omnidireccional', 'Figura 8', 'Multipatrón', 'Semicardioide'];
const rpMicSearchUrl = model => 'https://www.google.com/search?q=' + encodeURIComponent(`${model} micrófono ficha técnica respuesta en frecuencia`);
function rpMicList() { return Object.entries(rp.cat.microfonos).map(([modelo, m]) => ({...m, modelo})).sort((a, b) => a.modelo.localeCompare(b.modelo)); }
function rpMicLibrary() {
    return `<div class="avx-cardhead"><strong>Biblioteca de micrófonos</strong><span class="muted">Los que cargás quedan guardados para todos tus planes, con su ficha y curva.</span></div>
      ${rp.micEdit ? rpMicForm(rp.micEdit) : `<div class="row-tight"><input id="rpMicSearch" type="search" value="${esc(rp.micQ)}" placeholder="Buscar por modelo o característica: «cinta», «válvulas», «figura 8», «voz»…">
        <button class="mk-btn" onclick="rp.micEdit={};rpRepaintMics()">+ Agregar micrófono</button></div>
      <div id="rpMicList" class="rp-mic-list">${rpMicRows()}</div>`}`;
}
function rpMicRows() {
    const words = rp.micQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = rpMicList().filter(m => words.every(w => [m.modelo, m.tipo, m.patron, m.caracteristicas, m.notas, m.phantom ? 'phantom 48v' : 'sin phantom', m.propio ? 'propio mío' : ''].join(' ').toLowerCase().includes(w)));
    return list.slice(0, 40).map(m => `<div class="rp-mic-row"><span><b>${esc(m.modelo)}</b>${m.tengo ? ' <span class="chip">Tuyo</span>' : ''}
        <small class="muted">${esc([m.tipo, m.patron, m.phantom ? '48 V' : 'sin 48 V', m.caracteristicas].filter(Boolean).join(' · '))}</small></span>
      <span class="row-tight">${m.ficha_url ? `<a class="btn-link" href="${esc(m.ficha_url)}" target="_blank" rel="noopener noreferrer">Ficha ↗</a>` : ''}
        ${m.archivo ? `<a class="btn-link" href="/api/microfonos/${esc(m.key)}/ficha" target="_blank" rel="noopener noreferrer">Curva / PDF</a>` : ''}
        <a class="btn-link" href="${esc(rpMicSearchUrl(m.modelo))}" target="_blank" rel="noopener noreferrer">Buscar en la web ↗</a>
        <button class="link" onclick='rp.micEdit=${esc(JSON.stringify({...m}))};rpRepaintMics()'>${m.propio ? 'Editar' : 'Guardar como mío'}</button></span></div>`).join('')
        || `<p class="muted">Ningún micrófono coincide.${rp.micQ ? ` <button class="link" onclick="rp.micEdit={modelo:${esc(JSON.stringify(rp.micQ.toUpperCase()))}};rpRepaintMics()">Agregar «${esc(rp.micQ.toUpperCase())}»</button>` : ''}</p>`;
}
function rpMicForm(m) {
    return `<div class="rp-mic-form">
      ${rpField('Modelo', `<input id="rpMicModel" value="${esc(m.modelo || '')}" placeholder="MARCA MODELO" ${m.propio ? 'readonly' : ''}>`)}
      ${rpField('Tipo', `<select id="rpMicType">${RP_MIC_TYPES.map(k => `<option ${k === m.tipo ? 'selected' : ''}>${k}</option>`).join('')}</select>`)}
      ${rpField('Patrón', `<select id="rpMicPattern">${RP_PATTERNS.map(k => `<option ${k === m.patron ? 'selected' : ''}>${k}</option>`).join('')}</select>`)}
      <label class="chk"><input id="rpMicPhantom" type="checkbox" ${m.phantom ?? true ? 'checked' : ''}> Necesita phantom 48 V</label>
      ${rpField('Características (para buscarlo)', `<input id="rpMicChars" value="${esc(m.caracteristicas || '')}" placeholder="Ej.: voces, guitarras, brillante, alta presión">`)}
      ${rpField('Enlace a la ficha técnica', `<input id="rpMicLink" type="url" value="${esc(m.ficha_url || '')}" placeholder="https://…">`)}
      ${rpField('Notas', `<textarea id="rpMicNotes" rows="2" maxlength="600">${esc(m.notas || '')}</textarea>`)}
      ${m.propio ? `<label class="mk-btn rp-mic-upload">${m.archivo ? 'Reemplazar' : 'Subir'} ficha o curva (PDF o imagen)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden onchange="rpMicUpload('${esc(m.key)}',this.files[0]).catch(report)"></label>`
        : '<p class="insp-help">Guardalo para poder subirle la ficha o la curva de respuesta.</p>'}
      <div class="row-tight"><button class="btn-primary" onclick="rpMicSave().catch(report)">Guardar</button>
        <a class="btn-link" href="${esc(rpMicSearchUrl(m.modelo || 'micrófono'))}" target="_blank" rel="noopener noreferrer">Buscar la ficha en la web ↗</a>
        ${m.propio ? `<button class="link menu-danger" onclick="rpMicDelete('${esc(m.key)}').catch(report)">Quitar de la biblioteca</button>` : ''}
        <button class="alt" onclick="rp.micEdit=null;rpRepaintMics()">Cancelar</button></div></div>`;
}
function rpRepaintMics() {
    const box = $('rpMicLib'); if (!box) return;
    box.innerHTML = rpMicLibrary();
    const search = $('rpMicSearch'); if (search) search.oninput = () => { rp.micQ = search.value; $('rpMicList').innerHTML = rpMicRows(); };
    const list = $('rpMics'); if (list) list.innerHTML = Object.keys(rp.cat.microfonos).map(m => `<option value="${esc(m)}"></option>`).join('');
}
async function rpMicSave() {
    const saved = await api('/api/microfonos', body({modelo: $('rpMicModel').value, tipo: $('rpMicType').value, patron: $('rpMicPattern').value, phantom: $('rpMicPhantom').checked,
        caracteristicas: $('rpMicChars').value, ficha_url: $('rpMicLink').value.trim(), notas: $('rpMicNotes').value}));
    rp.cat.microfonos[saved.modelo] = saved;
    rp.micEdit = saved; rpRepaintMics();
    notify(`${saved.modelo} quedó en tu biblioteca de micrófonos.`);
}
async function rpMicUpload(key, file) {
    if (!file) return;
    const data = new FormData(); data.append('file', file);
    const response = await fetch('/api/microfonos/' + encodeURIComponent(key) + '/ficha', {method: 'POST', body: data});
    const saved = await response.json();
    if (!response.ok) throw Error(saved.error || 'No se pudo subir la ficha.');
    rp.cat.microfonos[saved.modelo] = saved; rp.micEdit = saved; rpRepaintMics();
}
async function rpMicDelete(key) {
    await api('/api/microfonos/' + encodeURIComponent(key) + '/borrar', body({}));
    rp.cat = await api('/api/plan-grabacion/catalogo');
    rp.micEdit = null; rpRepaintMics();
}
async function rpRememberMic(model, info) {
    // Un modelo que no conocíamos se guarda solo en la biblioteca, para la próxima vez.
    if (!model || rpMicInfo(model)) return;
    const saved = await api('/api/microfonos', body({modelo: model, tipo: info.tipo || '', patron: info.patron || '', phantom: info.phantom ?? true})).catch(() => null);
    if (!saved) return;
    rp.cat.microfonos[saved.modelo] = saved; rpRepaintMics();
    notify(`Guardé ${saved.modelo} en tu biblioteca de micrófonos: completale el tipo y la ficha cuando quieras.`);
}
function rpMicCard(model) {
    const m = rpMicInfo(model); if (!model) return '';
    if (!m) return `<p class="insp-help">${esc(model)} no está en tu biblioteca.</p>`;
    return `<div class="rp-mic-card"><b>${esc(model)}</b><small class="muted">${esc([m.tipo, m.patron, m.phantom ? '48 V' : 'sin 48 V'].filter(Boolean).join(' · '))}</small>
      <span class="row-tight">${m.ficha_url ? `<a class="btn-link" href="${esc(m.ficha_url)}" target="_blank" rel="noopener noreferrer">Ficha ↗</a>` : ''}${m.archivo ? `<a class="btn-link" href="/api/microfonos/${esc(m.key)}/ficha" target="_blank" rel="noopener noreferrer">Curva / PDF</a>` : ''}
        <a class="btn-link" href="${esc(rpMicSearchUrl(model))}" target="_blank" rel="noopener noreferrer">Buscar ↗</a></span></div>`;
}

// ── Fichas técnicas y rider: adjuntos de la etapa Grabación ──
async function rpLoadDocs() {
    const work = await api('/api/produccion/' + rp.sid);
    rp.docs = (work.archivos || []).filter(a => a.etapa === 'grabacion' && !/\.(wav|wave|aif|aiff|aifc|mp3|flac|m4a|ogg|aac)$/i.test(a.nombre));
    const box = $('rpDocs'); if (box) box.innerHTML = rpDocsCard();
}
function rpDocsCard() {
    return `<div class="avx-cardhead"><strong>Fichas técnicas y rider</strong><span class="muted">Rider del artista, equipos del estudio, planos. Quedan como adjuntos de la etapa Grabación.</span></div>
      ${rp.docs.length ? `<div class="rp-mic-list">${rp.docs.map(d => `<div class="rp-mic-row"><span><b>${esc(d.nombre)}</b></span><a class="btn-link" href="/api/produccion/archivo/${d.id}" download>Descargar</a></div>`).join('')}</div>`
        : '<p class="muted">Todavía no hay fichas ni rider para esta canción.</p>'}
      <label class="mk-btn rp-mic-upload">+ Subir ficha o rider<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt" hidden onchange="rpDocUpload([...this.files]).catch(report)"></label>`;
}
async function rpDocUpload(files) {
    for (const file of files) {
        const data = new FormData(); data.append('file', file);
        const response = await fetch(`/api/produccion/${rp.sid}/archivos/grabacion`, {method: 'POST', body: data});
        if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || 'No se pudo subir ' + file.name + '.');
    }
    await rpLoadDocs();
    notify(files.length === 1 ? 'Ficha agregada a la etapa Grabación.' : `${files.length} archivos agregados a la etapa Grabación.`);
}

// ── Una toma con varios micrófonos: cada cápsula puede ser un modelo distinto (con alerta si es un par estéreo) ──
function rpNewMicFields(key) {
    const tech = rpTech(key);
    if (rpIsDI(key)) return `<p class="insp-help">${key === 'di_estereo' ? 'Caja directa estéreo: dos canales de línea (L y R), sin micrófono.' : 'Caja directa: no lleva micrófono.'}</p>`;
    if (tech.mics.length === 1) return rpField('Micrófono (modelo)', `<input id="rpNewMic" list="rpMics" placeholder="SHURE SM57, AKG C414…">`);
    return tech.mics.map((m, i) => rpField(`Micrófono ${esc(m.et || i + 1)}`, `<input id="${i ? 'rpNewMic' + i : 'rpNewMic'}" list="rpMics" placeholder="${i ? 'Igual al primero' : 'SHURE SM57, AKG C414…'}">`)).join('')
        + '<p class="insp-help">Si no tenés dos iguales, poné otro modelo en el segundo: el plan te avisa para revisar nivel y fase.</p>';
}
function rpMemberMics(members) {
    return `<div class="rp-member-mics"><span class="insp-kicker">Micrófono de cada cápsula</span>${members.map(m => rpField(`${esc(m.etiqueta || 'Mic')} · canal ${m.canal || '—'}`,
        `<input list="rpMics" value="${esc(m.mic)}" placeholder="Modelo" onchange="rpSetMic('${m.id}',this.value)">`)).join('')}
      ${rpMicCard(members[0].mic)}</div>`;
}
function rpSetMic(id, value) {
    const s = rpSource(id); if (!s) return;
    s.mic = value.trim().toUpperCase();
    const info = rpMicInfo(s.mic);
    if (info) { s.tipo = info.tipo; s.patron = info.patron; s.phantom = info.phantom; }
    else if (s.mic) rpRememberMic(s.mic, {tipo: s.tipo, patron: s.patron, phantom: s.phantom});
    rpChanged();
}
function rpPairWarnings() {
    const seen = new Set(), out = [];
    for (const s of rp.plan.fuentes) {
        const key = rpGroupKey(s);
        if (seen.has(key) || s.tecnica === 'doble' || rpIsDI(s.tecnica)) continue;
        seen.add(key);
        const members = rpGroup(s), models = [...new Set(members.map(m => m.mic).filter(Boolean))];
        if (members.length > 1 && models.length > 1)
            out.push(`${s.fuente || 'Toma'} (${rpTech(s.tecnica).nombre}): micrófonos distintos (${models.join(' y ')}). Lo ideal es un par igual; si no hay, igualá niveles y revisá la fase.`);
    }
    return out;
}

// ── Cables por el borde: cada cable sale a la pared más cercana de su sala, la recorre y llega al equipo.
// Así el centro de la sala queda libre para ver músicos y micrófonos. Cada cable va en su propio carril. ──
function rpRoute(a, b) {
    const room = 'fuente' in a ? rpRoom(a.sala) : null;
    if (!room || (b.x >= room.x && b.x <= room.x + room.w && b.y >= room.y && b.y <= room.y + room.h && !['patchbay', 'stagebox', 'consola', 'interfaz'].includes(b.tipo))) return [a, b];
    rp._lanes = rp._lanes || {};
    const lane = rp._lanes[room.id] = (rp._lanes[room.id] ?? -1) + 1;
    const inset = 8 + (lane % 7) * 5;
    const x0 = room.x + inset, x1 = room.x + room.w - inset, y0 = room.y + 30 + inset, y1 = room.y + room.h - inset;
    if (x1 - x0 < 20 || y1 - y0 < 20) return [a, b];
    const W = x1 - x0, H = y1 - y0, P = 2 * (W + H);
    const onEdge = pt => {
        const x = Math.min(x1, Math.max(x0, pt.x)), y = Math.min(y1, Math.max(y0, pt.y));
        const d = [[y - y0, {x, y: y0}], [x1 - x, {x: x1, y}], [y1 - y, {x, y: y1}], [x - x0, {x: x0, y}]];
        return d.sort((m, n) => m[0] - n[0])[0][1];
    };
    const at = q => q.y === y0 ? q.x - x0 : q.x === x1 ? W + q.y - y0 : q.y === y1 ? W + H + x1 - q.x : 2 * W + H + y1 - q.y;
    const corners = [[0, {x: x0, y: y0}], [W, {x: x1, y: y0}], [W + H, {x: x1, y: y1}], [2 * W + H, {x: x0, y: y1}]];
    const p1 = onEdge(a), p2 = onEdge(b), s1 = at(p1), s2 = at(p2);
    const forward = ((s2 - s1) % P + P) % P, route = [a, p1];
    const along = forward <= P - forward
        ? corners.map(([s, c]) => [((s - s1) % P + P) % P, c]).filter(([d]) => d > 0 && d < forward).sort((m, n) => m[0] - n[0])
        : corners.map(([s, c]) => [((s1 - s) % P + P) % P, c]).filter(([d]) => d > 0 && d < P - forward).sort((m, n) => m[0] - n[0]);
    along.forEach(([, c]) => route.push(c));
    route.push(p2, b);
    return route;
}
const rpPathD = route => route.map((q, i) => `${i ? 'L' : 'M'}${Math.round(q.x * 10) / 10},${Math.round(q.y * 10) / 10}`).join('');
function rpCablePath(a, b, cls, color) { return `<path class="${cls}" d="${rpPathD(rpRoute(a, b))}"${color ? ` stroke="${color}"` : ''}/>`; }

// ── Etiquetas de micrófono legibles: canal, etiqueta y modelo en grande; técnica y fuente debajo.
// Se ubican alrededor del micrófono donde no pisan a otra etiqueta ni a otro micrófono, con una línea guía. ──
function rpMicLabels() {
    rp._lanes = {};   // los carriles de cables se vuelven a contar en el próximo dibujo
    const placed = [], [Wc, Hc] = rp.cat.lienzo, out = [], done = new Set();
    const mics = rp.plan.fuentes.map(s => ({x: s.x - 12, y: s.y - 12, w: 24, h: 24}));
    const hits = r => [...placed, ...mics].filter(o => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y).length
        + (r.x < 0 || r.y < 0 || r.x + r.w > Wc || r.y + r.h > Hc ? 5 : 0);
    for (const s of rp.plan.fuentes) {
        if (done.has(s.id)) continue;
        const members = rpGroup(s), together = RP_COINCIDENT.has(s.tecnica) && members.length > 1 && members.every(m => Math.hypot(m.x - s.x, m.y - s.y) < 3);
        const shown = together ? members : [s];
        shown.forEach(m => done.add(m.id));
        const models = [...new Set(shown.map(m => m.mic).filter(Boolean))];
        const line1 = `${shown.map(m => m.canal || '?').join('·')}${!together && s.etiqueta && s.etiqueta !== 'DI' ? ' ' + s.etiqueta : ''} · ${rpIsDI(s.tecnica) ? (s.tecnica === 'di_estereo' ? 'DI estéreo' : 'DI') : models.join(' / ') || 'sin micrófono'}`;
        const line2 = `${rpTech(s.tecnica).nombre} · ${s.fuente || 'Fuente'}`;
        const w = Math.round(Math.max(line1.length * 7.4, line2.length * 6.1) + 18), h = 36;
        const options = [[18, -h - 6], [18, 8], [-18 - w, -h - 6], [-18 - w, 8], [-w / 2, 22], [-w / 2, -h - 24]]
            .map(([dx, dy]) => ({x: s.x + dx, y: s.y + dy, w, h}));
        const box = options.reduce((best, r) => hits(r) < hits(best) ? r : best, options[0]);
        placed.push(box);
        const lx = Math.max(box.x, Math.min(s.x, box.x + box.w)), ly = Math.max(box.y, Math.min(s.y, box.y + box.h));
        const color = rpRoom(s.sala)?.color || '#E5484D';
        out.push(`<g class="rp-label" pointer-events="none"><line x1="${s.x}" y1="${s.y}" x2="${lx}" y2="${ly}" class="rp-label-lead"/>
          <rect x="${box.x}" y="${box.y}" width="${w}" height="${h}" rx="6" class="rp-label-box"/><rect x="${box.x}" y="${box.y}" width="4" height="${h}" rx="2" fill="${color}"/>
          <text x="${box.x + 10}" y="${box.y + 15}" class="rp-label-1">${esc(line1)}</text><text x="${box.x + 10}" y="${box.y + 29}" class="rp-label-2">${esc(line2)}</text></g>`);
    }
    return out.join('');
}

// ── Auriculares: el envío sale de la consola por su bus (Bus 1-2 para una sala, Bus 3-4 para otra) y entra a la sala
// por el borde, como los demás cables. La etiqueta del bus va junto a los auriculares. ──
function rpPhonesCable(e, hub, index) {
    const room = rpRoomAt(e.x, e.y), control = rpRoomAt(hub.x, hub.y);
    const route = room && room !== control ? rpRoute({...e, fuente: '', sala: room.id}, hub).reverse() : [hub, e];
    const bus = e.salida || `Bus ${index * 2 + 1}-${index * 2 + 2}`;
    const end = route.at(-2) || hub;
    const tx = e.x + (end.x < e.x ? -10 : 10), ty = e.y + (end.y < e.y ? -18 : 26);
    return `<path class="rp-hp" d="${rpPathD(route)}"/><text x="${tx}" y="${ty}" text-anchor="${end.x < e.x ? 'end' : 'start'}" class="rp-link-tag rp-hp-tag${e.salida ? '' : ' is-suggested'}">${esc(bus)}${e.salida ? '' : ' (sugerido)'}</text>`;
}
// «Ordenar cables»: cada patchbay va al borde de su sala que mira a la consola y los auriculares a un rincón libre;
// los auriculares sin bus reciben uno en orden (Bus 1-2, Bus 3-4…). Se puede deshacer con Ctrl+Z.
function rpTidyCables() {
    const p = rp.plan, before = JSON.parse(JSON.stringify(p));
    const hub = p.equipos.find(e => e.tipo === 'consola') || p.equipos.find(e => e.tipo === 'interfaz');
    const control = hub && rpRoomAt(hub.x, hub.y);
    const rooms = [...p.salas].filter(r => r !== control).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', {numeric: true}));
    let bus = 1;
    for (const room of rooms) {
        const inside = e => e.x >= room.x && e.x <= room.x + room.w && e.y >= room.y && e.y <= room.y + room.h;
        const toward = hub ? {x: hub.x - (room.x + room.w / 2), y: hub.y - (room.y + room.h / 2)} : {x: 0, y: 1};
        p.equipos.filter(e => ['patchbay', 'stagebox'].includes(e.tipo) && inside(e)).forEach((e, i) => {
            const below = hub && hub.y > room.y + room.h, above = hub && hub.y < room.y;
            if (below || above || Math.abs(toward.y) >= Math.abs(toward.x)) {   // la consola está abajo o arriba: el patchbay va a ese borde
                e.x = Math.min(room.x + room.w - 60, Math.max(room.x + 60, hub ? hub.x : room.x + room.w / 2)) - i * 90;
                e.y = (below || (!above && toward.y > 0)) ? room.y + room.h - 22 : room.y + 50;
            } else {
                e.x = toward.x > 0 ? room.x + room.w - 60 : room.x + 60;
                e.y = room.y + room.h / 2 + i * 36;
            }
        });
        p.equipos.filter(e => e.tipo === 'auriculares' && inside(e)).forEach((e, i) => {
            e.x = room.x + room.w - 70; e.y = room.y + 52 + i * 34;
            if (!e.salida) { e.salida = `Bus ${bus}-${bus + 1}`; const mix = p.mezclas.find(m => m.id === e.mezcla); if (mix && !mix.salida) mix.salida = e.salida; }
            bus += 2;
        });
    }
    atUndo.push({label: 'Cables ordenados', undo: () => { rp.plan = JSON.parse(JSON.stringify(before)); rpChanged(); }, redo: () => rpTidyCables()});
    rpChanged();
}
