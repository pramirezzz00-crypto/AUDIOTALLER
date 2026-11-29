// Estudios: tu directorio de estudios (ficha con salas, canales, micrófonos e instrumentos), búsqueda afuera
// (Google Maps, OpenStreetMap y directorios externos en el navegador) y compatibilidad con el plan de grabación.
// No se copian datos de terceros: lo que encontrás afuera lo cargás vos en tu directorio.
const st = {tab: 'mine', list: [], ext: [], types: [], sources: [], sel: null, plans: [], song: '', result: null, mics: []};
const ST_VERDICT = {Compatible: 'ok-green', 'Compatible con reemplazos': 'ok-green', 'Compatible si llevás equipo': 'warn-amber', 'Falta confirmar': 'warn-amber', Incompatible: 'trash-permanent'};
const ST_STATE = {tiene: ['✓', 'Tiene'], reemplazo: ['≈', 'Reemplazo posible'], aporta: ['↗', 'Lo llevás vos'], falta: ['✕', 'Falta'], desconocido: ['?', 'Sin dato']};
const ST_QUERY = {'Estudio de grabación': 'estudios de grabación', 'Estudio de mezcla y mastering': 'estudio de mezcla y mastering', 'Home studio': 'home studio grabación',
    'Sala de ensayo': 'salas de ensayo', 'Estudio audiovisual': 'estudio audiovisual', 'Doblaje y locución': 'estudio de doblaje y locución', Podcast: 'estudio de podcast'};

async function openStudios(tab = 'mine', song = '') {
    st.tab = tab; if (song) st.song = song;
    go('studiosPane');
    await loadStudios();
}
async function loadStudios() {
    const [data, plans, cat] = await Promise.all([api('/api/estudios'), api('/api/estudios/planes'), st.mics.length ? null : api('/api/plan-grabacion/catalogo')]);
    st.list = data.estudios; st.ext = data.externos; st.types = data.tipos; st.sources = data.fuentes; st.plans = plans;
    if (cat) st.mics = Object.keys(cat.microfonos);
    if (st.sel && st.sel !== 'new' && !st.list.some(s => s.id === st.sel)) st.sel = null;
    if (st.tab === 'compat' && st.song) await stCompat(st.song, false);
    paintStudios();
}
function paintStudios() {
    const root = $('studiosPane');
    root.innerHTML = `<header class="prod-head"><div><div class="eyebrow">Herramientas</div><h1>Estudios</h1>
        <p class="muted">Tu directorio de estudios y cuál sirve para tu plan de grabación: canales, micrófonos, salas e instrumentos, cerca tuyo.</p></div></header>
      <nav class="mig-tabs">${[['mine', `Mis estudios ${st.list.length}`], ['search', 'Buscar afuera'], ['compat', 'Compatibilidad con un plan']].map(([id, label]) => `<button class="${st.tab === id ? 'is-on' : ''}" onclick="st.tab='${id}';paintStudios()">${label}</button>`).join('')}</nav>
      ${st.tab === 'mine' ? stMine() : st.tab === 'search' ? stSearch() : stCompatView()}
      <datalist id="stMics">${st.mics.map(m => `<option value="${esc(m)}"></option>`).join('')}</datalist>`;
}
// ── Mis estudios ──
function stMine() {
    const cur = st.sel === 'new' ? {nombre: '', tipo: st.types[0], salas: [], microfonos: [], instrumentos: [], contacto: {}, fuente: st.sources[0]} : st.list.find(s => s.id === st.sel);
    return `<div class="row-tight"><button class="btn-primary" onclick="st.sel='new';paintStudios()">+ Nuevo estudio</button>
        <label class="mk-btn">Importar ficha (.studio.json)<input type="file" accept=".json,application/json" hidden onchange="stImport(this.files[0]).catch(report)"></label></div>
      <div class="st-layout"><div class="st-grid">${st.list.map(s => `<button class="card st-card ${s.id === st.sel ? 'is-on' : ''}" onclick="st.sel='${s.id}';paintStudios()">
          <span class="st-card-head"><strong>${s.favorito ? '★ ' : ''}${esc(s.nombre)}</strong><small class="muted">${esc(s.tipo)}</small></span>
          <small class="muted">${esc([s.localidad, s.provincia].filter(Boolean).join(', ') || 'Sin ubicación')}</small>
          <small>${[s.entradas != null && s.entradas + ' entradas', s.microfonos?.length && s.microfonos.reduce((a, m) => a + m.cantidad, 0) + ' micrófonos', s.salas?.length && countLabel(s.salas.length, 'sala', 'salas')].filter(Boolean).join(' · ') || 'Sin inventario'}</small>
          <span class="st-src ${s.fuente === 'Confirmado por el estudio' ? 'ok' : ''}">${esc(s.fuente)} · ${esc(s.actualizado || '')}</span></button>`).join('')
        || '<p class="muted">Todavía no cargaste estudios. Buscalos en «Buscar afuera» y cargá los que te interesen, o importá la ficha que te pase un estudio.</p>'}</div>
        ${cur ? stEditor(cur) : ''}</div>`;
}
function stEditor(s) {
    const f = (label, html, wide) => `<label class="fld ${wide ? 'wide' : ''}">${label}${html}</label>`;
    const v = value => esc(value ?? '');
    return `<form class="card st-editor" id="stForm" onsubmit="event.preventDefault();stSave().catch(report)">
      <div class="avx-cardhead"><strong>${s.id ? 'Ficha del estudio' : 'Nuevo estudio'}</strong><span class="muted">Lo que no sepas dejalo vacío: cuenta como «sin dato», no como «no tiene».</span></div>
      <div class="st-form-grid">${f('Nombre', `<input name="nombre" value="${v(s.nombre)}" required maxlength="120">`, true)}
        ${f('Tipo', `<select name="tipo">${st.types.map(t => `<option ${t === s.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
        ${f('Origen de los datos', `<select name="fuente">${st.sources.map(t => `<option ${t === s.fuente ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
        ${f('Provincia', `<input name="provincia" value="${v(s.provincia)}" ${stdAttrs('provincia')}>`)}${f('Localidad / barrio', `<input name="localidad" value="${v(s.localidad)}">`)}
        ${f('Dirección', `<input name="direccion" value="${v(s.direccion)}">`, true)}
        ${f('Sitio web', `<input name="web" value="${v(s.web)}" placeholder="https://…">`)}${f('Instagram', `<input name="c_instagram" value="${v(s.contacto?.instagram)}">`)}
        ${f('WhatsApp', `<input name="c_whatsapp" value="${v(s.contacto?.whatsapp)}" placeholder="+54 9 …">`)}${f('Mail', `<input name="c_email" value="${v(s.contacto?.email)}" type="email">`)}
        ${f('Tarifa', `<input name="tarifa" value="${v(s.tarifa)}" placeholder="Ej.: $30.000 la hora con técnico">`)}
        <label class="fld chk"><input type="checkbox" name="favorito" ${s.favorito ? 'checked' : ''}> Favorito</label></div>
      <span class="insp-label">Capacidad</span>
      <div class="st-form-grid">${f('Entradas simultáneas', `<input name="entradas" inputmode="numeric" value="${v(s.entradas)}" placeholder="Ej.: 32">`)}
        ${f('Cabinas de aislación', `<input name="cabinas" inputmode="numeric" value="${v(s.cabinas)}">`)}${f('Mezclas de auriculares', `<input name="mezclas_auriculares" inputmode="numeric" value="${v(s.mezclas_auriculares)}">`)}
        ${f('Frecuencia máxima', `<select name="frecuencia_max"><option value="">Sin dato</option>${[48000, 96000, 192000].map(r => `<option value="${r}" ${s.frecuencia_max === r ? 'selected' : ''}>${formatRate(r)}</option>`).join('')}</select>`)}
        ${f('Consola / preamps', `<input name="consola" value="${v(s.consola)}">`)}${f('DAW', `<input name="daw" value="${v(s.daw)}" placeholder="Pro Tools, Cubase…">`)}
        ${f('Monitoreo', `<input name="monitoreo" value="${v(s.monitoreo)}" placeholder="Monitores y sistema de auriculares">`, true)}</div>
      <span class="insp-label">Micrófonos</span>
      <div id="stMicRows">${(s.microfonos?.length ? s.microfonos : [{modelo: '', cantidad: 1}]).map(m => stMicRow(m)).join('')}</div>
      <div class="row-tight"><button type="button" class="mk-btn" onclick="$('stMicRows').insertAdjacentHTML('beforeend', stMicRow({modelo:'',cantidad:1}))">+ Micrófono</button>
        <label class="chk"><input type="checkbox" name="inventario_completo" ${s.inventario_completo ? 'checked' : ''}> La lista de micrófonos e instrumentos está completa</label></div>
      <span class="insp-label">Instrumentos y salas</span>
      <div class="st-form-grid">${f('Instrumentos disponibles (separados por coma)', `<input name="instrumentos" value="${v((s.instrumentos || []).join(', '))}" placeholder="Piano de cola, batería, amplificadores…" ${stdAttrs('instrumento', true)}>`, true)}
        ${f('Salas (una por línea: nombre · m² · aislación)', `<textarea name="salas" rows="3" placeholder="Sala A · 40 · no&#10;Cabina 1 · 6 · sí">${v((s.salas || []).map(r => [r.nombre, r.m2 || '', r.aislacion ? 'sí' : 'no'].join(' · ')).join('\n'))}</textarea>`, true)}
        ${f('Notas', `<textarea name="notas" rows="2">${v(s.notas)}</textarea>`, true)}</div>
      <div class="row-tight"><button class="btn-primary">Guardar</button>
        ${s.id ? `<a class="mk-btn" href="/api/estudios/${s.id}/exportar" download>Exportar ficha</a>
          <a class="mk-btn" href="${esc(stMapsUrl([s.nombre, s.direccion, s.localidad, s.provincia].filter(Boolean).join(', ')))}" target="_blank" rel="noopener noreferrer">Ver en Google Maps ↗</a>
          <button type="button" class="trash-permanent" onclick="stDelete('${s.id}').catch(report)">Borrar</button>` : '<button type="button" class="alt" onclick="st.sel=null;paintStudios()">Cancelar</button>'}</div></form>`;
}
function stMicRow(m) {
    return `<div class="row-tight st-mic"><input data-mic="modelo" value="${esc(m.modelo)}" list="stMics" placeholder="Modelo (SHURE SM57…)" aria-label="Modelo">
      <input data-mic="cantidad" inputmode="numeric" value="${esc(m.cantidad)}" aria-label="Cantidad"><button type="button" class="link" onclick="this.parentElement.remove()">Quitar</button></div>`;
}
async function stSave() {
    const form = $('stForm'), val = name => form.elements[name]?.value?.trim() ?? '';
    const data = {nombre: val('nombre'), tipo: val('tipo'), fuente: val('fuente'), provincia: stdNormalize('provincia', val('provincia')), localidad: val('localidad'),
        direccion: val('direccion'), web: val('web'), tarifa: val('tarifa'), favorito: form.elements.favorito.checked, consola: val('consola'), daw: val('daw'), monitoreo: val('monitoreo'),
        entradas: val('entradas'), cabinas: val('cabinas'), mezclas_auriculares: val('mezclas_auriculares'), frecuencia_max: val('frecuencia_max'),
        inventario_completo: form.elements.inventario_completo.checked, notas: val('notas'), actualizado: new Date().toISOString().slice(0, 10),
        contacto: {whatsapp: val('c_whatsapp'), email: val('c_email'), instagram: val('c_instagram')},
        instrumentos: stdNormalize('instrumento', val('instrumentos'), true).split(',').map(x => x.trim()).filter(Boolean),
        microfonos: [...form.querySelectorAll('.st-mic')].map(row => ({modelo: row.querySelector('[data-mic=modelo]').value.trim(), cantidad: Number(row.querySelector('[data-mic=cantidad]').value) || 1})).filter(m => m.modelo),
        salas: val('salas').split('\n').map(line => line.split('·').map(x => x.trim())).filter(p => p[0]).map(([nombre, m2, iso]) => ({nombre, m2: Number(m2) || 0, aislacion: /^s[ií]/i.test(iso || '')}))};
    const saved = await api('/api/estudios' + (st.sel && st.sel !== 'new' ? '/' + st.sel : ''), body(data));
    st.sel = saved.id; await loadStudios(); notify('Estudio guardado.');
}
async function stDelete(id) {
    if (!await appConfirm({title: 'Borrar estudio', message: '¿Borrar esta ficha de tu directorio?', detail: 'Solo se borra de AudioTaller.', confirmLabel: 'Borrar', danger: true})) return;
    await api('/api/estudios/' + id + '/borrar', body({})); st.sel = null; await loadStudios();
}
async function stImport(file) {
    if (!file) return;
    if (file.size > 2_000_000) throw Error('La ficha es demasiado grande.');
    const saved = await api('/api/estudios/importar', body(JSON.parse(await file.text())));
    st.sel = saved.id; await loadStudios(); notify(`Ficha de «${saved.nombre}» importada. Revisá los datos.`);
}
// ── Buscar afuera ──
const stMapsUrl = query => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
const stOsmUrl = query => 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(query);
function stSearch() {
    return `<section class="card st-search"><div class="avx-cardhead"><strong>Buscar estudios en el mapa</strong><span class="muted">Se abre en tu navegador. Gratis y sin claves.</span></div>
      <div class="st-form-grid"><label class="fld">Qué buscás<select id="stQType">${st.types.map(t => `<option>${t}</option>`).join('')}</select></label>
        <label class="fld">Provincia<input id="stQProv" ${stdAttrs('provincia')} placeholder="Buenos Aires"></label>
        <label class="fld">Localidad o barrio<input id="stQLoc" placeholder="Palermo, Mar del Plata…"></label></div>
      <div class="row-tight"><button class="btn-primary" onclick="stOpenSearch('maps')">Buscar en Google Maps ↗</button><button class="mk-btn" onclick="stOpenSearch('osm')">Buscar en OpenStreetMap ↗</button></div>
      <p class="insp-help">Cuando encuentres uno que te sirva, cargalo en «Mis estudios» con lo que sepas: AudioTaller no copia datos de Google ni de otros sitios.</p></section>
      <span class="insp-label">Directorios especializados</span>
      <div class="st-ext">${st.ext.map(d => `<a class="card st-ext-card" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(d.nombre)} ↗</strong><small class="muted">${esc(d.desc)}</small></a>`).join('')}</div>`;
}
function stOpenSearch(kind) {
    const query = [ST_QUERY[$('stQType').value] || 'estudios de grabación', $('stQLoc').value.trim(), stdNormalize('provincia', $('stQProv').value), 'Argentina'].filter(Boolean).join(' ');
    const link = document.createElement('a'); link.href = kind === 'osm' ? stOsmUrl(query) : stMapsUrl(query); link.target = '_blank'; link.rel = 'noopener noreferrer';
    document.body.appendChild(link); link.click(); link.remove();
}
// ── Compatibilidad con el plan de grabación ──
async function stCompat(song, repaint = true) {
    st.song = song; st.result = song ? await api('/api/estudios/compatibilidad/' + song) : null;
    if (repaint) paintStudios();
}
function stCompatView() {
    const r = st.result, req = r?.requisitos;
    return `<section class="card"><div class="row-tight"><label class="fld">Plan de grabación<select onchange="stCompat(this.value).catch(report)"><option value="">Elegí una canción…</option>
        ${st.plans.map(p => `<option value="${p.id}" ${p.id === st.song ? 'selected' : ''}>${esc(p.titulo)} · ${esc(p.artista)} (${countLabel(p.fuentes, 'entrada', 'entradas')})</option>`).join('')}</select></label>
        ${st.song ? `<button class="link" onclick="openRecordingPlan('${st.song}').catch(report)">Abrir el plan</button>` : ''}</div>
      ${!st.plans.length ? '<p class="muted">Ninguna canción tiene plan de grabación todavía: armalo desde la etapa Grabación de la canción.</p>' : ''}
      ${req ? `<p class="muted">Necesita: <b>${req.entradas}</b> entradas ${req.simultanea ? 'simultáneas' : 'por toma (overdubs)'} · ${countLabel(req.mezclas, 'mezcla', 'mezclas')} de auriculares
        ${req.cabinas ? '· ' + countLabel(req.cabinas, 'cabina', 'cabinas') : ''}${req.instrumentos.length ? ' · ' + req.instrumentos.join(', ') : ''} · ${formatRate(req.frecuencia)}</p>` : ''}</section>
      ${r ? (r.resultados.length ? `<div class="st-results">${r.resultados.map(x => stResult(x)).join('')}</div>` : '<p class="muted">No tenés estudios cargados para comparar.</p>') : ''}`;
}
function stResult(x) {
    const s = x.estudio;
    return `<article class="card st-result"><div class="st-result-head"><div><strong>${s.favorito ? '★ ' : ''}${esc(s.nombre)}</strong><br><small class="muted">${esc([s.localidad, s.provincia].filter(Boolean).join(', '))}${s.tarifa ? ' · ' + esc(s.tarifa) : ''}</small></div>
        <span class="${ST_VERDICT[x.veredicto]}">${esc(x.veredicto)}</span></div>
      <small class="muted">Datos conocidos: ${x.cobertura} % · ${esc(s.fuente)} · actualizado ${esc(s.actualizado || '—')}</small>
      <ul class="st-rows">${x.filas.map(f => `<li class="st-${f.estado}"><b>${ST_STATE[f.estado][0]}</b> ${esc(f.requisito)} <small class="muted">${esc(f.detalle || ST_STATE[f.estado][1])}</small></li>`).join('')}</ul>
      <p class="insp-help">La disponibilidad para tu fecha no está confirmada: consultala al pedir la cotización.</p>
      <div class="row-tight"><button class="btn-primary" onclick="stQuote('${s.id}').catch(report)">Pedir cotización</button>
        <button class="mk-btn" onclick="stUseStudio('${s.id}').catch(report)">Usar en el plan</button></div></article>`;
}
async function stQuote(id) {
    const x = st.result.resultados.find(r => r.estudio.id === id), s = x.estudio;
    const {plan, cancion} = await api('/api/plan-grabacion/' + st.song);
    const sources = [...plan.fuentes].sort((a, b) => (a.canal || 999) - (b.canal || 999));
    const mine = sources.filter(f => f.aporta === 'Productor' && f.mic).map(f => f.mic);
    const pending = x.filas.filter(f => ['desconocido', 'reemplazo', 'falta'].includes(f.estado)).map(f => `- ${f.requisito}: ${f.detalle}`);
    const text = `Hola${s.nombre ? ' ' + s.nombre : ''}! Quería pedir una cotización para grabar «${cancion.titulo}»${cancion.artista ? ' de ' + cancion.artista : ''}.
${plan.fecha ? 'Fecha tentativa: ' + plan.fecha + '. ' : ''}Grabación ${plan.modo === 'simultanea' ? 'simultánea' : 'por overdubs'} a ${formatRate(plan.frecuencia)} / ${plan.bits} bits.
Entradas (${sources.length}):
${sources.map(f => `${f.canal || '-'}. ${f.fuente}${f.etiqueta ? ' (' + f.etiqueta + ')' : ''} · ${f.mic || (String(f.tecnica).startsWith('di') ? 'DI' : 'micrófono a definir')}`).join('\n')}
${plan.mezclas.length ? `Mezclas de auriculares: ${plan.mezclas.length}.\n` : ''}${mine.length ? `Llevo: ${[...new Set(mine)].join(', ')}.\n` : ''}${pending.length ? `Para confirmar:\n${pending.join('\n')}\n` : ''}¿Qué disponibilidad y tarifa tendrían? ¡Gracias!`;
    let copied = false;
    try { copied = window.pywebview?.api?.copy_text ? await window.pywebview.api.copy_text(text) : (await navigator.clipboard.writeText(text), true); } catch { copied = false; }
    const phone = String(s.contacto?.whatsapp || '').replace(/[^\d]/g, '');
    notify(copied ? 'Pedido de cotización copiado: pegalo en WhatsApp o en un mail.' : 'No se pudo copiar: lo abro para que lo envíes.');
    if (phone) { const a = document.createElement('a'); a.href = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.appendChild(a); a.click(); a.remove(); }
    else if (!copied && s.contacto?.email) { const a = document.createElement('a'); a.href = `mailto:${encodeURIComponent(s.contacto.email)}?subject=${encodeURIComponent('Cotización de grabación: ' + cancion.titulo)}&body=${encodeURIComponent(text)}`; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); }
}
async function stUseStudio(id) {
    const s = st.result.resultados.find(r => r.estudio.id === id).estudio;
    const {plan} = await api('/api/plan-grabacion/' + st.song);
    plan.estudio = [s.nombre, s.localidad].filter(Boolean).join(', ');
    await api('/api/plan-grabacion/' + st.song, body(plan));
    notify(`«${s.nombre}» quedó como estudio del plan de grabación.`);
}
