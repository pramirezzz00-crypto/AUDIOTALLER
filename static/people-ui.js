// Artistas · tarjetas por proyecto artístico (redondas: solistas y alias; cuadradas: grupos),
// ficha con integrantes y roles, y alta en 4 pasos. La ficha anterior sigue disponible.
const ppl = {list: [], q: '', type: '', relation: '', sel: '', wizard: null};
const PROJECT_TYPES = ['Solista', 'Banda', 'Dúo', 'Agrupación / colectivo', 'Ensamble / orquesta', 'Proyecto o alias'];
const RELATIONS = ['Del estudio', 'Cliente', 'Colaborador'];
const PERSON_ROLES = ['Intérprete', 'Autor/a de letra', 'Autor/a de música', 'Producción / arreglos'];
const PLATFORM_LABELS = {spotify: 'Spotify', apple: 'Apple Music', youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', bandcamp: 'Bandcamp', soundcloud: 'SoundCloud', web: 'Sitio web'};
const roundType = type => type === 'Solista' || type === 'Proyecto o alias';

async function openArtistsPane() { go('artistsPane'); await loadArtistsPane(); }
async function loadArtistsPane() {
    ppl.list = await api('/api/artistas-rediseno');
    // Lo que ya se usó en la biblioteca también se sugiere (sellos, localidades y géneros propios).
    stdLearn('genero', ppl.list.map(a => a.genero)); stdLearn('sello', ppl.list.map(a => a.sello));
    stdLearn('localidad', ppl.list.map(a => artistPlace(a).localidad));
    if (!ppl.list.some(a => a.id === ppl.sel)) ppl.sel = ppl.list[0]?.id || '';
    paintArtists();
}
function avatar(a, cls = 'av') {
    const shape = roundType(a.tipo_proyecto) ? 'round' : 'square';
    if (/^data:image\/(png|jpeg);base64,/.test(a.imagen || '')) return `<span class="${cls} ${shape}"><img src="${a.imagen}" alt=""></span>`;
    return `<span class="${cls} ${shape}" style="${placeholderArt(a.id, 'demo')}"><b>${esc(artistInitials(a.nombre))}</b></span>`;
}
function paintArtists() {
    const root = $('artistsPane');
    if (ppl.wizard) return paintWizard(root);
    if (ppl.view === 'radar') return paintRadar(root);
    const q = ppl.q.trim().toLowerCase();
    const list = ppl.list.filter(a => (!q || [a.nombre, ...a.personas.map(p => p.nombre + ' ' + (p.instrumentos || ''))].join(' ').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().includes(q.normalize('NFD').replace(/\p{Diacritic}/gu, '')))
        && (!ppl.type || a.tipo_proyecto === ppl.type) && (!ppl.relation || a.relacion === ppl.relation));
    const cur = ppl.list.find(a => a.id === ppl.sel);
    const keepFocus = document.activeElement?.id === 'pplQ';
    root.innerHTML = `
      ${artistsTabsHeader()}
      <div class="prod-tools"><label class="search-box"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
          <input id="pplQ" type="search" placeholder="Buscar artista, integrante o instrumento…" value="${esc(ppl.q)}"></label>
        ${viewSeg('artistas')}<select aria-label="Relación" onchange="ppl.relation=this.value;paintArtists()"><option value="">Toda relación</option>${RELATIONS.map(r => `<option ${ppl.relation === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="chips">${[['', 'Todos'], ...PROJECT_TYPES.map(t => [t, t])].map(([id, label]) => `<button class="chip-btn ${ppl.type === id ? 'is-on' : ''}" onclick="ppl.type='${id}';paintArtists()">${label} <span class="mono">${id ? ppl.list.filter(a => a.tipo_proyecto === id).length : ppl.list.length}</span></button>`).join('')}</div>
      <div class="ppl-layout">
        <div class="ppl-grid" data-view="artistas">${list.map(a => `<button class="ppl-card ${a.id === ppl.sel ? 'is-on' : ''}" onclick="if(ppl.sel!=='${a.id}'){ppl.sel='${a.id}';paintArtists()}" ondblclick="openArtist('${a.id}',true).catch(report)" title="Doble clic para ver todas sus producciones">
            ${avatar(a)}${a.alertas.length ? '<i class="ppl-alert" title="Tiene datos pendientes"></i>' : ''}
            ${afStateOf(a.id) === 'recibido' ? '<span class="ppl-form ok">● Respondió el formulario</span>' : afStateOf(a.id) === 'pendiente' ? '<span class="ppl-form">○ Formulario enviado</span>' : ''}
            <strong>${esc(a.nombre)}</strong><small>${esc(a.tipo_proyecto)} · ${esc(a.relacion)}</small>
            <small class="muted">${countLabel(a.discos.length, 'disco', 'discos')} · ${countLabel(a.canciones, 'canción', 'canciones')}</small></button>`).join('')
            || `<p class="muted">${ppl.list.length ? 'Ningún artista coincide.' : 'Todavía no hay artistas. Creá el primero.'}</p>`}</div>
        ${cur ? artistDetail(cur) : ''}
      </div>`;
    const input = $('pplQ');
    input.oninput = () => { ppl.q = input.value; const pos = input.selectionStart; paintArtists(); $('pplQ').focus(); $('pplQ').setSelectionRange(pos, pos); };
    if (keepFocus) input.focus();
}
function artistDetail(a) {
    return `<aside class="card ppl-detail">
      <div class="row-tight"><label class="ppl-photo" title="${a.imagen ? 'Cambiar foto' : 'Agregar foto'}">${avatar(a, 'av av-big')}<span class="ppl-photo-cta">${a.imagen ? 'Cambiar' : '＋ Foto'}</span><input type="file" accept="image/jpeg,image/png" hidden onchange="artistPhoto('${a.id}',this.files[0]).catch(report)"></label>
        <div><span class="insp-kicker">${esc([a.tipo_proyecto, a.genero, a.relacion].filter(Boolean).join(' · '))}</span><h2 style="margin:2px 0">${esc(a.nombre)}</h2>${a.ciudad ? `<small class="muted">${esc(a.ciudad)}${a.sello ? ' · ' + esc(a.sello) : ''}</small><br>` : ''}
        <span class="${a.completo ? 'ok-green' : 'warn-amber'}">${a.completo ? '✓ Listo para publicar' : 'Faltan datos para publicar'}</span></div></div>
      <div class="ppl-counts"><span><b>${a.discos.length}</b>discos</span><span><b>${a.canciones}</b>canciones</span><span><b>${a.videos}</b>audiovisuales</span></div>
      ${a.alertas.length ? `<div class="ppl-alerts">${a.alertas.map(t => `<span>! ${esc(t)}</span>`).join('')}</div>` : ''}
      <span class="insp-label">Integrantes</span>
      ${a.personas.map(p => `<div class="ppl-person"><strong>${esc(p.nombre)}</strong><small>${esc(p.roles.join(' · ') || 'Sin rol')}</small>
        <small class="mono muted">${[p.sadaic && 'SADAIC ' + p.sadaic, p.ipi && 'IPI ' + p.ipi, p.aadi && 'AADI ' + p.aadi, p.instrumentos].filter(Boolean).map(esc).join(' · ')}</small></div>`).join('') || '<span class="muted">Sin integrantes cargados.</span>'}
      <span class="insp-label">Producciones</span>
      <div class="row-tight">${a.discos.map(d => `<button class="chip-btn" onclick="openGlobalAlbum('${d.id}','${a.id}').catch(report)">◉ ${esc(d.nombre)}</button>`).join('') || '<span class="muted">Sin discos.</span>'}
        <button class="btn-ghost" onclick="openArtist('${a.id}',true).catch(report)">Ver todas</button></div>
      <span class="insp-label">Contacto y portal</span>
      <span class="muted">${esc([a.contacto.email, a.contacto.whatsapp || a.contacto.telefono].filter(Boolean).join(' · ') || 'Sin contacto')}${a.portal ? ' · portal: ' + esc(a.portal) : ''}</span>
      ${Object.keys(a.plataformas).length ? `<div class="row-tight">${Object.entries(a.plataformas).map(([k, url]) => `<a class="chip-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(PLATFORM_LABELS[k] || k)} ↗</a>`).join('')}</div>` : ''}
      ${a.bio ? `<span class="insp-label">Biografía</span><p class="muted" style="margin:0">${esc(a.bio)}</p>` : ''}
      <div class="row-tight"><button class="btn-primary" onclick="startWizard('${a.id}')">Editar ficha</button><button class="alt" onclick="startWizard('${a.id}',1)">Integrantes</button><button class="trash-permanent" onclick="moveEntityToTrash('artista','${a.id}').catch(report)">Mover a Papelera</button></div></aside>`;
}

// ── Alta en 4 pasos (también para editar), igual al mockup. Se puede guardar incompleto. ──
const WIZ_STEPS = [['Datos del artista/banda', 'Foto, nombre, tipo, género'], ['Otros datos del artista', 'Identidad, roles e instrumentos'], ['Plataformas existentes', 'Spotify, Apple, YouTube'], ['Contacto y portal', 'WhatsApp, mail, acceso']];
const isSolo = d => d.tipo_proyecto === 'Solista';
const wizSteps = d => WIZ_STEPS.map((s, i) => i === 1 ? [isSolo(d) ? 'Otros datos del artista' : 'Otros datos de sus artistas', isSolo(d) ? 'Identidad, roles e instrumentos' : 'Integrantes, autores e instrumentos'] : s);
function newArtist() { go('artistsPane'); (ppl.list.length ? Promise.resolve() : loadArtistsPane()).then(() => startWizard()).catch(report); }
function startWizard(id, step = 0) {
    if (trail.at(-1) !== 'artistsPane') go('artistsPane');
    const a = ppl.list.find(x => x.id === id);
    const pick = a ? JSON.parse(JSON.stringify({nombre: a.nombre, imagen: a.imagen || '', tipo_proyecto: a.tipo_proyecto, relacion: a.relacion, genero: a.genero || '', ciudad: a.ciudad || '',
        sello: a.sello || '', bio: a.bio || '', personas: a.personas, plataformas: a.plataformas, contacto: a.contacto, portal: a.portal, portal_activo: a.portal_activo !== false,
        primer_lanzamiento: !!a.primer_lanzamiento, historial_integrantes: a.historial_integrantes || [], ...artistPlace(a)})) : null;
    ppl.wizard = {step, id: id || '', path: 'manual', open: 0, data: pick || {nombre: '', imagen: '', tipo_proyecto: 'Solista', relacion: 'Cliente', genero: '', ciudad: '',
        localidad: '', provincia: '', pais: 'Argentina', sello: '', bio: '',
        personas: [{nombre: '', roles: ['Intérprete']}], plataformas: {}, contacto: {}, portal: '', portal_activo: true, primer_lanzamiento: false}};
    paintArtists();
}
// Localidad, provincia y país. Las fichas anteriores tenían todo junto en «ciudad» («Mar del Plata, Argentina»):
// se separa reconociendo provincias y países de las listas; lo que no se reconoce queda como localidad.
function artistPlace(a) {
    if (a.localidad || a.provincia || a.pais) return {localidad: a.localidad || '', provincia: a.provincia || '', pais: a.pais || ''};
    const out = {localidad: '', provincia: '', pais: ''}, rest = [];
    for (const part of String(a.ciudad || '').split(',').map(p => p.trim()).filter(Boolean)) {
        const country = stdOne('pais', part), province = stdOne('provincia', part);
        if (!out.pais && STD.pais.includes(country)) out.pais = country;
        else if (!out.provincia && STD.provincia.includes(province)) out.provincia = province;
        else rest.push(stdOne('localidad', part));
    }
    out.localidad = rest.join(', ');
    if (!out.pais && (out.provincia || out.localidad)) out.pais = out.provincia ? 'Argentina' : '';
    return out;
}
function placeText(d) { return [d.localidad, d.provincia, d.pais].map(v => String(v || '').trim()).filter(Boolean).join(', '); }
function wizardMissing(d) {
    const out = [];
    if (!d.nombre.trim()) out.push('nombre del proyecto');
    if (!d.imagen) out.push('foto o logo');
    if (!d.personas.some(p => p.nombre)) out.push('al menos una persona');
    d.personas.filter(p => p.nombre).forEach(p => {
        if (p.roles.some(r => r.startsWith('Autor')) && !p.sadaic && p.sadaic_estado !== 'No') out.push(`SADAIC de ${p.nombre}`);
        if (p.roles.includes('Intérprete') && !p.aadi && p.aadi_estado !== 'No') out.push(`AADI de ${p.nombre}`);
    });
    if (!d.primer_lanzamiento) { if (!d.plataformas.spotify) out.push('perfil de Spotify'); if (!d.plataformas.apple) out.push('enlace de Apple Music'); }
    if (!d.contacto.email && !d.contacto.whatsapp) out.push('un contacto');
    return out;
}
function wizSummary(d) {
    const missing = wizardMissing(d), total = 6 + d.personas.length * 2, pct = Math.max(5, Math.round(100 * (1 - Math.min(missing.length, total) / total)));
    return `<span class="avx-lbl">${missing.length ? 'Para publicar' : 'Listo para publicar'}</span><span class="wz-bar"><i style="width:${missing.length ? pct : 100}%;background:${missing.length ? '#FFB547' : '#5ED17E'}"></i></span>
      <span>${missing.length ? 'Faltan: ' + esc(missing.join(', ')) : '✓ Tiene todo lo necesario'}</span><small class="muted">Se puede guardar incompleto: lo que falte se pide después o por formulario.</small>`;
}
// Actualiza solo el resumen mientras se escribe (sin redibujar la pantalla, para no perder el foco ni el clic).
function wizRefresh() { readWizard(); const box = $('wzSum'); if (box) box.innerHTML = wizSummary(ppl.wizard.data); }
function wizStepDone(d, i) {
    return [() => d.nombre.trim() && d.imagen, () => d.personas.some(p => p.nombre), () => d.primer_lanzamiento || d.plataformas.spotify, () => d.contacto.email || d.contacto.whatsapp][i]();
}
function paintWizard(root) {
    const w = ppl.wizard, d = w.data;
    root.innerHTML = `<div class="wz">
      <header class="wz-head"><button class="btn-ghost" onclick="ppl.wizard=null;paintArtists()">← Artistas</button>
        <h1>${w.id ? 'Editar · ' + esc(d.nombre || 'artista') : 'Nuevo artista'}</h1>
        <div class="wz-paths"><button class="wz-path ${w.path === 'manual' ? 'on' : ''}" onclick="readWizard();ppl.wizard.path='manual';paintArtists()"><b>✎ Cargar los datos yo</b><span>Completás vos la ficha: proyecto, integrantes y autores, plataformas y contacto. Podés guardarla incompleta.</span></button>
          <button class="wz-path ${w.path === 'form' ? 'on' : ''}" onclick="readWizard();ppl.wizard.path='form';paintArtists()"><b>✆ Enviar un formulario al artista</b><span>Le llega un enlace por WhatsApp o mail, lo completa desde el celular y vos revisás e importás lo que mandó.</span></button></div></header>
      ${w.path === 'form' ? `<section class="card wiz-form" id="afPanel">${artistFormPanel()}</section>` : `
      <div class="wz-body">
        <aside class="wz-side">${wizSteps(d).map(([t, sub], i) => `<button class="wz-step ${i === w.step ? 'on' : ''}" onclick="wizardGo(${i})"><i class="${wizStepDone(d, i) && i !== w.step ? 'done' : ''}">${wizStepDone(d, i) && i !== w.step ? '✓' : i + 1}</i><span><b>${t}</b><small>${sub}</small></span></button>`).join('')}
          <div class="wz-sum" id="wzSum">${wizSummary(d)}</div></aside>
        <div class="wz-main"><section class="card wz-card">${[wizProject, wizPeople, wizPlatforms, wizContact][w.step](d)}</section>
          <div class="wz-foot">${w.step ? '<button class="alt" onclick="wizardGo(ppl.wizard.step-1)">← Anterior</button>' : '<span></span>'}
            <span class="row-tight"><button class="alt" onclick="saveWizard(true).catch(report)">${w.id ? 'Guardar' : 'Guardar borrador'}</button>
              ${w.step < 3 ? '<button class="btn-primary" onclick="wizardGo(ppl.wizard.step+1)">Siguiente →</button>' : `<button class="btn-primary" onclick="saveWizard().catch(report)">${w.id ? 'Guardar cambios' : 'Crear artista'}</button>`}</span></div></div>
      </div>`}</div>`;
    root.querySelectorAll('[data-w],[data-p][data-k],[data-plat],[data-c]').forEach(el => el.addEventListener('input', () => readWizard()));
    root.querySelectorAll('[data-repaint]').forEach(el => el.addEventListener('change', () => { readWizard(); paintArtists(); }));
    root.querySelectorAll('[data-p][data-k],[data-plat],[data-c],[data-w]').forEach(el => el.addEventListener('input', () => wizRefresh()));
    const zone = $('wzPhoto');
    if (zone) {
        zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('over'));
        zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) wizardPhoto(f).catch(report); });
    }
}
// Achica la foto en la PC antes de guardarla (máx. 900 px), así nunca supera el límite de 2 MB.
async function wizardPhoto(file) {
    if (!file || !/^image\/(png|jpeg)$/.test(file.type)) throw Error('Elegí una imagen JPG o PNG.');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(Error('No se pudo leer la imagen.')); i.src = url; });
        const k = Math.min(1, 900 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas'); canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const png = file.type === 'image/png' && file.size < 600_000;
        readWizard(); ppl.wizard.data.imagen = canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88);
        paintArtists();
    } finally { URL.revokeObjectURL(url); }
}
const wzField = (label, html, wide) => `<label class="wz-f ${wide ? 'wide' : ''}"><span>${label}</span>${html}</label>`;
const wzIn = (key, val, ph = '', attrs = '') => `<input data-w="${key}" value="${esc(val || '')}" placeholder="${esc(ph)}" ${attrs}>`;
function wizProject(d) {
    const shape = roundType(d.tipo_proyecto) ? 'round' : 'square';
    return `<div class="avx-cardhead"><strong>Datos del artista/banda</strong><span class="muted">El nombre con el que sale en las plataformas. Los discos se registran aparte, en Producciones. ${isSolo(d) ? 'Los datos personales van en el paso siguiente.' : 'Cada integrante se carga en el paso siguiente.'}</span></div>
      <div class="wz-proj">
        <label id="wzPhoto" class="wz-photo ${shape}" title="Elegí o arrastrá la foto">${d.imagen ? `<img src="${d.imagen}" alt="Foto de ${esc(d.nombre)}">` : `<span>＋<b>Foto o logo</b><small>JPG o PNG · arrastrala o hacé clic</small></span>`}
          <input type="file" accept="image/jpeg,image/png" onchange="wizardPhoto(this.files[0]).catch(report)" hidden></label>
        <div class="wz-grid">
          ${wzField('Nombre artístico', wzIn('nombre', d.nombre, 'Luna Austral', 'maxlength="150"'), true)}
          <div class="wz-f wide"><span>Tipo</span><div class="wz-chips">${PROJECT_TYPES.map(t => `<button type="button" class="wz-chip ${d.tipo_proyecto === t ? 'on' : ''}" onclick="wizSetType('${t}')">${t}</button>`).join('')}</div></div>
          ${wzField('Género principal', wzIn('genero', d.genero, 'Elegí o escribí: Pop alternativo', stdAttrs('genero')))}
          ${wzField('Relación con el estudio', `<select data-w="relacion">${RELATIONS.map(t => `<option ${d.relacion === t ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
          <div class="wz-f wide"><span>País de residencia, provincia y localidad</span><div class="wz-grid three">
            ${wzIn('pais', d.pais, 'País de residencia', stdAttrs('pais') + ' aria-label="País de residencia" data-repaint')}
            ${wzIn('provincia', d.provincia, d.pais && d.pais !== 'Argentina' ? 'Provincia o estado' : 'Provincia', (!d.pais || d.pais === 'Argentina' ? stdAttrs('provincia') : '') + ' aria-label="Provincia"')}
            ${wzIn('localidad', d.localidad, 'Localidad: Mar del Plata', stdAttrs('localidad') + ' aria-label="Localidad"')}</div></div>
          ${wzField('Sello (si tiene)', wzIn('sello', d.sello, 'Independiente', stdAttrs('sello')))}
          ${wzField('Biografía corta (para la ficha y el pitch)', `<textarea data-w="bio" rows="3" maxlength="2000" placeholder="Dos o tres líneas sobre el proyecto">${esc(d.bio || '')}</textarea>`, true)}
        </div>
        ${ppl.wizard.id ? `<p class="insp-help wide">¿Músico o técnico con especialidades, formación o notas? <button class="link" onclick="editArtistLegacy('${ppl.wizard.id}')">Datos adicionales</button></p>` : ''}
        ${d.imagen ? `<div class="wz-photoacts"><button class="link" onclick="$('wzPhoto').querySelector('input').click()">Cambiar foto</button> · <button class="link" onclick="readWizard();ppl.wizard.data.imagen='';paintArtists()">Quitar</button></div>` : ''}
      </div>`;
}
function wizPeople(d) {
    const open = ppl.wizard.open;
    const badge = (ok, label, need) => need ? `<span class="wz-badge ${ok ? 'ok' : 'warn'}">${label}${ok ? ' ✓' : ' · falta'}</span>` : '';
    const solo = isSolo(d);
    if (solo && !d.personas.length) d.personas.push({nombre: d.nombre, roles: ['Intérprete']});
    const list = solo ? d.personas.slice(0, 1) : d.personas;
    return `<div class="avx-cardhead"><strong>${solo ? 'Otros datos del artista' : 'Otros datos de sus artistas'}</strong><span class="muted">${solo ? 'La persona detrás del proyecto: identidad, roles e instrumentos.' : 'Cada integrante con sus roles e instrumentos. Al guardar, cada músico queda también registrado por separado (para trabajarlo después como sesionista).'}</span></div>
      ${list.map((p, i) => { const author = p.roles.some(r => r.startsWith('Autor')), perf = p.roles.includes('Intérprete');
        return `<div class="wz-person ${open === i ? 'open' : ''}">
          <button type="button" class="wz-phead" onclick="readWizard();ppl.wizard.open=${open === i ? -1 : i};paintArtists()"><span class="wz-ini">${esc(artistInitials(p.nombre || '?'))}</span>
            <span><b>${esc(p.nombre || 'Persona nueva')}</b><small>${esc([p.nombre_legal, p.roles.join(', ')].filter(Boolean).join(' · ') || 'Sin roles')}</small></span>
            <span class="wz-badges">${badge(p.sadaic || p.sadaic_estado === 'No', 'SADAIC', author)}${badge(p.aadi || p.aadi_estado === 'No', 'AADI', perf)}</span><span>${open === i ? '▲' : '▼'}</span></button>
          ${open === i ? `<div class="wz-pbody">
            <span class="avx-lbl">Roles</span><div class="wz-chips">${PERSON_ROLES.map(r => `<button type="button" class="wz-chip ${p.roles.includes(r) ? 'on' : ''}" onclick="wizRole(${i},'${r}')">${p.roles.includes(r) ? '✓ ' : ''}${r}</button>`).join('')}</div>
            <span class="avx-lbl">Identidad</span><div class="wz-grid four">
              ${wzField('Nombre artístico', `<input data-p="${i}" data-k="nombre" value="${esc(p.nombre)}">`)}${wzField('Nombre y apellido legal', `<input data-p="${i}" data-k="nombre_legal" value="${esc(p.nombre_legal || '')}">`)}
              ${wzField('CUIT / CUIL', `<input data-p="${i}" data-k="cuit" value="${esc(p.cuit || '')}" inputmode="numeric">`)}${wzField('Nacionalidad', `<input data-p="${i}" data-k="nacionalidad" value="${esc(p.nacionalidad || '')}" placeholder="Argentina" ${stdAttrs('pais')}>`)}
              ${wzField('Mail', `<input data-p="${i}" data-k="email" value="${esc(p.email || '')}" type="email">`)}${wzField('Teléfono', `<input data-p="${i}" data-k="telefono" value="${esc(p.telefono || '')}">`)}</div>
            <span class="avx-lbl">Instrumentos <small class="muted">· todos los que toca (sirve para buscarlo como sesionista)</small></span>${wizInstruments(p, i)}
            ${author ? `<span class="avx-lbl">Autoría · para SADAIC y la metadata</span><div class="wz-grid">
              ${wzField('¿Socia/o de SADAIC?', `<select data-p="${i}" data-k="sadaic_estado" data-repaint>${['', 'Sí', 'No', 'En trámite', 'No sé'].map(o => `<option value="${o}" ${(p.sadaic_estado || '') === o ? 'selected' : ''}>${o || 'Elegir…'}</option>`).join('')}</select>`)}
              ${p.sadaic_estado !== 'No' ? wzField('N.º de socio SADAIC', `<input data-p="${i}" data-k="sadaic" value="${esc(p.sadaic || '')}">`) + wzField('Código IPI (autor)', `<input data-p="${i}" data-k="ipi" value="${esc(p.ipi || '')}" inputmode="numeric" placeholder="9 a 11 dígitos">`) : ''}</div>` : ''}
            ${perf ? `<span class="avx-lbl">Interpretación · para AADI</span><div class="wz-grid">
              ${wzField('¿Asociada/o a AADI?', `<select data-p="${i}" data-k="aadi_estado" data-repaint>${['', 'Sí', 'No', 'En trámite', 'No sé'].map(o => `<option value="${o}" ${(p.aadi_estado || '') === o ? 'selected' : ''}>${o || 'Elegir…'}</option>`).join('')}</select>`)}
              ${p.aadi_estado !== 'No' ? wzField('N.º AADI', `<input data-p="${i}" data-k="aadi" value="${esc(p.aadi || '')}">`) : ''}
              ${wzField('N.º CAPIF (si tiene)', `<input data-p="${i}" data-k="capif" value="${esc(p.capif || '')}">`)}</div>` : ''}
            ${p.artista_id ? `<p class="insp-help">Ficha individual: <button class="link" onclick="ppl.sel='${p.artista_id}';ppl.wizard=null;paintArtists()">ver a ${esc(p.nombre)} como músico</button></p>` : ''}
            ${solo ? '' : `<button class="link" onclick="readWizard();ppl.wizard.data.personas.splice(${i},1);ppl.wizard.open=-1;paintArtists()">Quitar del proyecto</button>`}</div>` : ''}</div>`; }).join('')}
      ${solo ? '' : `<div class="row-tight"><button class="alt" onclick="readWizard();ppl.wizard.data.personas.push({nombre:'',roles:['Intérprete']});ppl.wizard.open=ppl.wizard.data.personas.length-1;paintArtists()">+ Agregar integrante</button>
        <button class="alt" onclick="wizPickMusician().catch(report)">Sumar un músico ya registrado</button></div>`}
      ${!solo && d.historial_integrantes?.length ? `<details class="avx-edit"><summary>Historial de integrantes</summary>${d.historial_integrantes.slice().reverse().map(h => `<div class="muted">${esc(new Date(h.fecha).toLocaleDateString('es-AR'))} · ${esc(h.nombre)} · ${esc(h.accion)}</div>`).join('')}</details>` : ''}
      <p class="insp-help">No se piden datos bancarios: SADAIC, AADI y la distribuidora pagan directo a cada titular. «No sé» está bien: se completa después.</p>`;
}
function wizRole(i, role) {
    readWizard();
    const roles = ppl.wizard.data.personas[i].roles;
    ppl.wizard.data.personas[i].roles = roles.includes(role) ? roles.filter(r => r !== role) : [...roles, role];
    paintArtists();
}
function wizPlatforms(d) {
    const main = [['spotify', 'Spotify (enlace o URI)'], ['apple', 'Apple Music (enlace)'], ['youtube', 'YouTube (canal)'], ['instagram', 'Instagram']];
    const more = Object.keys(PLATFORM_LABELS).filter(k => !main.some(m => m[0] === k));
    return `<div class="avx-cardhead"><strong>Perfiles en plataformas</strong><span class="muted">Sirven para que cada lanzamiento caiga en el perfil correcto (AMA los pide). Si es su primer lanzamiento, marcalo abajo.</span></div>
      <div class="wz-grid four">${main.map(([k, l]) => wzField(l, `<input data-plat="${k}" value="${esc(d.plataformas[k] || '')}" placeholder="${d.primer_lanzamiento ? 'Se crea en el lanzamiento' : 'Falta'}">`)).join('')}</div>
      <details class="avx-edit"><summary>Más plataformas</summary><div class="wz-grid four">${more.map(k => wzField(PLATFORM_LABELS[k], `<input data-plat="${k}" value="${esc(d.plataformas[k] || '')}" placeholder="https://…">`)).join('')}</div></details>
      <label class="wz-check"><input type="checkbox" data-w="primer_lanzamiento" data-repaint ${d.primer_lanzamiento ? 'checked' : ''}> Es su primer lanzamiento: crear perfiles nuevos en las plataformas</label>`;
}
function wizContact(d) {
    return `<div class="avx-cardhead"><strong>Contacto y portal</strong><span class="muted">Con quién hablás y cómo escucha y comenta las mezclas.</span></div>
      <div class="wz-grid">${wzField('Persona de contacto', `<input data-c="nombre" value="${esc(d.contacto.nombre || '')}" placeholder="Manager o integrante">`)}
        ${wzField('WhatsApp', `<input data-c="whatsapp" value="${esc(d.contacto.whatsapp || '')}" placeholder="+54 9 11 …">`)}
        ${wzField('Mail', `<input data-c="email" value="${esc(d.contacto.email || '')}" type="email">`)}</div>
      <span class="avx-lbl">Mánager (si tiene)</span>
      <div class="wz-grid">${wzField('Nombre y apellido', `<input data-c="manager_nombre" value="${esc(d.contacto.manager_nombre || '')}">`)}
        ${wzField('Teléfono', `<input data-c="manager_telefono" value="${esc(d.contacto.manager_telefono || '')}">`)}
        ${wzField('Mail', `<input data-c="manager_email" value="${esc(d.contacto.manager_email || '')}" type="email">`)}</div>
      <span class="avx-lbl">Portal de escucha</span>
      <div class="wz-chips"><button type="button" class="wz-chip ${d.portal_activo ? 'on' : ''}" onclick="readWizard();ppl.wizard.data.portal_activo=true;paintArtists()">Crear acceso al portal</button>
        <button type="button" class="wz-chip ${!d.portal_activo ? 'on' : ''}" onclick="readWizard();ppl.wizard.data.portal_activo=false;paintArtists()">Sin portal por ahora</button></div>
      ${d.portal_activo ? (isSolo(d) ? wzField('Mail con el que entra al portal', wzIn('portal', d.portal || d.personas[0]?.email || d.contacto.email, 'Con este mail escucha y deja devoluciones'), true)
        : `${wzField('Mail principal del portal', wzIn('portal', d.portal || d.contacto.email || d.personas.find(p => p.email)?.email, 'Con este mail se publica la playlist'), true)}
          <div class="wz-portal-members"><span class="avx-lbl">Acceso individual de cada integrante</span>
          ${d.personas.filter(p => p.nombre).map(p => `<div class="row-tight"><b>${esc(p.nombre)}</b><span class="${p.email ? '' : 'warn-amber'}">${esc(p.email || 'sin mail: cargalo en «Otros datos de sus artistas»')}</span></div>`).join('') || '<p class="muted">Todavía no hay integrantes.</p>'}
          <p class="insp-help">Cada integrante entra al portal con su propio mail y una contraseña que se genera al publicar.</p></div>`) : ''}`;
}
function readWizard() {
    const d = ppl.wizard.data, root = $('artistsPane');
    root.querySelectorAll('[data-w]').forEach(el => { d[el.dataset.w] = el.type === 'checkbox' ? el.checked : el.value; });
    root.querySelectorAll('[data-p][data-k]').forEach(el => { d.personas[el.dataset.p][el.dataset.k] = el.value; });
    root.querySelectorAll('[data-plat]').forEach(el => { d.plataformas[el.dataset.plat] = el.value; });
    root.querySelectorAll('[data-c]').forEach(el => { d.contacto[el.dataset.c] = el.value; });
}
function wizardGo(step) { readWizard(); ppl.wizard.step = Math.max(0, Math.min(3, step)); paintArtists(); }
async function saveWizard(stay) {
    readWizard();
    const w = ppl.wizard, d = w.data;
    if (!d.nombre.trim()) { w.step = 0; paintArtists(); throw Error('Escribí el nombre del proyecto artístico.'); }
    const legacyType = roundType(d.tipo_proyecto) ? 'Solista' : 'Banda';
    for (const [key, list] of [['genero', 'genero'], ['provincia', 'provincia'], ['pais', 'pais']]) d[key] = stdNormalize(list, d[key]);
    d.ciudad = placeText(d);
    if (isSolo(d)) { d.personas = d.personas.slice(0, 1); if (d.personas[0] && !d.personas[0].nombre) d.personas[0].nombre = d.nombre.trim(); if (!d.portal) d.portal = d.personas[0]?.email || ''; }
    if (!w.id) w.id = (await api('/api/artistas', body({nombre: d.nombre.trim(), tipo: legacyType}))).id;
    if (!isSolo(d)) {
        // Registro individual de cada integrante (sin duplicar: si ya tiene ficha, se usa esa).
        for (const p of d.personas.filter(p => p.nombre && !p.artista_id)) {
            const same = ppl.list.find(a => a.tipo_proyecto === 'Solista' && a.nombre.trim().toLowerCase() === p.nombre.trim().toLowerCase());
            p.artista_id = same?.id || (await api('/api/artistas', body({nombre: p.nombre.trim(), tipo: 'Solista'}))).id;
            if (!same) await api('/api/artistas-rediseno/' + p.artista_id, body({nombre: p.nombre.trim(), tipo_proyecto: 'Solista', relacion: 'Colaborador', personas: [{...p, artista_id: ''}],
                contacto: {email: p.email || '', telefono: p.telefono || ''}, portal: p.email || '', portal_activo: true, genero: d.genero, localidad: d.localidad, provincia: d.provincia, pais: d.pais}));
        }
    }
    await api('/api/artistas-rediseno/' + w.id, body({...d, nombre: d.nombre.trim()}));
    ppl.sel = w.id;
    if (stay) { ppl.list = await api('/api/artistas-rediseno'); paintArtists(); notify('Guardado. Podés seguir completando.'); return; }
    ppl.wizard = null;
    await loadArtistsPane();
    notify('Artista guardado.');
}
// Cambiar la foto desde la ficha, sin entrar al alta.
async function artistPhoto(id, file) {
    const a = ppl.list.find(x => x.id === id); if (!a) return;
    startWizard(id); await wizardPhoto(file);
    await api('/api/artistas-rediseno/' + id, body({...ppl.wizard.data}));
    ppl.wizard = null; await loadArtistsPane(); notify('Foto actualizada.');
}

// ── Formulario para que el artista complete su ficha (portal del artista, enlace privado con vencimiento) ──
const AF_STATE = {pendiente: ['Esperando respuesta', 'warn-amber'], recibido: ['Respondido: revisalo', 'ok-green'], importado: ['Importado', 'muted'],
    vencido: ['Venció sin respuesta', 'muted'], anulado: ['Anulado', 'muted']};
ppl.af = {list: [], loadedFor: null, dias: 15, review: null, withProject: true, tipo: '', members: null};
function artistFormPanel() {
    const w = ppl.wizard, d = w.data, af = ppl.af;
    if (af.loadedFor !== (w.id || '')) { af.loadedFor = w.id || ''; af.list = []; af.review = null; if (w.id) afRefresh().catch(report); }
    if (af.review) return afReviewPanel();
    const until = days => new Date(Date.now() + days * 86400000).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'});
    setTimeout(() => afPortalStatus().catch(() => {}), 0);
    return `<h2>Formulario para que el artista complete sus datos</h2>
      <p class="muted">AudioTaller crea un enlace privado en tu portal. Se lo mandás por WhatsApp o mail, cada persona lo completa desde el celular sin crear cuenta
        (sus datos, instrumentos, SADAIC/AADI/CAPIF, plataformas y mánager) y vos revisás e importás dato por dato. Se envía una sola vez y vence.</p>
      ${afTypePicker(d)}
      ${w.id ? '' : `<label class="wz-f"><span>Nombre artístico (para crear la ficha)</span><input id="afName" value="${esc(d.nombre)}" placeholder="Luna Austral"></label>`}
      <div class="row-tight"><label class="wz-f"><span>El enlace vence en</span><select id="afDays" onchange="ppl.af.dias=Number(this.value)">${[3, 7, 15, 30].map(n => `<option value="${n}" ${af.dias === n ? 'selected' : ''}>${n} días (hasta el ${until(n)})</option>`).join('')}</select></label>
        <button class="btn-primary" onclick="afCreate().catch(afError)">${(af.tipo || d.tipo_proyecto) === 'Solista' ? 'Crear enlace para el artista' : 'Crear un enlace por integrante'}</button>
        ${w.id && d.personas.some(p => p.nombre) ? '<button class="mk-btn" onclick="afCreate(true).catch(afError)" title="El enlace llega con los datos actuales para que el artista los revise y complete">Pedir actualización</button>' : ''}</div>

      <p id="afStatus" class="muted" role="status"></p>
      ${af.list.length ? `<span class="avx-lbl">Pedidos enviados</span><div class="af-list">${af.list.map(f => { const [label, cls] = AF_STATE[f.estado] || [f.estado, 'muted'];
        return `<div class="af-row"><span class="${cls}">${esc(label)}${f.integrante ? ` · <b>${esc(f.integrante)}</b>` : ''}</span><small class="muted">creado ${esc(new Date(f.creado).toLocaleDateString('es-AR'))} · vence ${esc(new Date(f.vence).toLocaleDateString('es-AR'))}</small>
          <span class="row-tight">${f.estado === 'pendiente' ? `<button class="mk-btn" onclick="afInvite('${f.id}')">Copiar invitación</button><button class="mk-btn" onclick="afFetch('${f.id}').catch(afError)">Buscar respuesta</button><button class="link" onclick="afClose('${f.id}',false).catch(afError)">Anular</button>` : ''}
            ${f.estado === 'recibido' ? `<button class="btn-primary" onclick="afFetch('${f.id}',true).catch(afError)">Revisar e importar</button>` : ''}
            ${f.estado === 'importado' && f.tiene_respuesta ? `<button class="mk-btn" onclick="afHistory('${f.id}').catch(afError)">Ver respuesta</button>` : ''}</span></div>`; }).join('')}</div>` : ''}
      <p class="insp-help" id="afPortalState"></p>
      <p class="insp-help">El enlace usa tu portal del artista. Los datos viajan por tu propio proyecto de Firebase y se borran del portal al importarlos; la respuesta queda como registro en AudioTaller.</p>
      <button class="btn-ghost" onclick="ppl.wizard.path='manual';paintArtists()">Prefiero cargar los datos yo</button>`;
}
// Estado real del portal (no un texto fijo): si falta algo, lleva directo a configurarlo.
async function afPortalStatus() {
    const box = $('afPortalState'); if (!box || typeof portalStatusText !== 'function') return;
    const state = await api('/api/portal/config'), [text, cls] = portalStatusText(state);
    if (!box.isConnected) return;
    box.className = 'insp-help ' + cls;
    const ready = state.config?.projectId && state.google?.conectado && state.portal?.instalado && state.portal?.actualizado;
    box.innerHTML = esc(text) + (ready ? '' : ' <button class="link" onclick="portalSetupDialog().catch(report)">Configurar portal</button>');
}
function afError(error) {
    const box = $('afStatus');
    if (!box) return report(error);
    box.className = 'warn-amber';
    box.innerHTML = esc(error.message) + (/configur|conect|autoriz|Google|Firebase/i.test(error.message) ? ' <button class="link" onclick="portalSetupDialog().catch(report)">Portal del artista</button>' : '');
}
function afRepaint() { const panel = $('afPanel'); if (panel) panel.innerHTML = artistFormPanel(); }
async function afRefresh() {
    const id = ppl.wizard?.id; if (!id) return;
    ppl.af.list = await api('/api/portal/formularios?artista_id=' + encodeURIComponent(id));
    afRepaint();
}
async function afCreate(update = false) {
    const w = ppl.wizard;
    if (!w.id) {
        const name = ($('afName')?.value || '').trim();
        if (!name) throw Error('Escribí el nombre artístico para crear la ficha.');
        w.data.nombre = name;
        await saveWizard(true);
    }
    const status = $('afStatus'); status.className = 'muted'; status.textContent = 'Preparando el enlace…';
    const tipo = ppl.af.tipo || w.data.tipo_proyecto || 'Solista';
    const payload = update ? {artista_id: w.id, dias: ppl.af.dias, con_proyecto: true, precargar: true}
        : tipo === 'Solista' ? {artista_id: w.id, dias: ppl.af.dias, modo: 'solista', tipo_registro: 'Solista'}
        : {artista_id: w.id, dias: ppl.af.dias, modo: 'integrantes', tipo_registro: tipo, integrantes: afMembers(w.data).filter(m => m.on && m.nombre.trim())};
    if (payload.modo === 'integrantes' && !payload.integrantes.length) throw Error('Marcá al menos un integrante o agregá uno con su nombre.');
    const result = await cloudOperation('/api/portal/formularios', payload, status);
    afRefreshAlerts().catch(() => {});
    await afRefresh();
    if (result.enlaces?.length > 1) {
        status.className = 'ok-green';
        status.innerHTML = `✓ Se crearon ${result.enlaces.length} enlaces, uno por integrante. Copiá la invitación de cada uno en «Pedidos enviados».`;
    } else afInvite(result.id, result);
}
function afInviteText(form) {
    const d = ppl.wizard.data, until = new Date(form.vence).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'});
    if (form.integrante) return `¡Hola ${form.integrante.split(' ')[0]}! Te paso el formulario para cargar tus datos como integrante de ${d.nombre || 'el proyecto'} `
        + `(tus datos, instrumentos, SADAIC/AADI/CAPIF y plataformas). Lo completás desde el celular, sin crear cuenta: ${form.url}\nEl enlace vence el ${until}.`;
    return `¡Hola${d.contacto?.nombre ? ' ' + d.contacto.nombre.split(' ')[0] : ''}! Te paso el formulario para cargar los datos de ${d.nombre || 'tu proyecto'} `
        + `(tus datos, instrumentos, SADAIC/AADI/CAPIF, plataformas y mánager). Lo completás desde el celular, sin crear cuenta: ${form.url}\nEl enlace vence el ${until}.`;
}
async function afInvite(id, created) {
    const form = created || ppl.af.list.find(f => f.id === id); if (!form) return;
    const text = afInviteText(form), phone = String(ppl.wizard.data.contacto?.whatsapp || '').replace(/[^\d]/g, '');
    let copied = false;
    try { copied = window.pywebview?.api?.copy_text ? await window.pywebview.api.copy_text(text) : (await navigator.clipboard.writeText(text), true); } catch { copied = false; }
    const status = $('afStatus');
    if (status) {
        status.className = 'ok-green';
        status.innerHTML = `${copied ? '✓ Invitación copiada: pegala en WhatsApp o en un mail.' : 'Copiá la invitación:'} <a href="${esc(form.url)}" target="_blank" rel="noopener noreferrer">Abrir el formulario ↗</a>
          ${phone ? ` · <a href="https://wa.me/${phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp con el mensaje ↗</a>` : ''}
          ${copied ? '' : `<textarea class="af-copy" rows="3" readonly>${esc(text)}</textarea>`}`;
    }
}
async function afFetch(id, review) {
    const status = $('afStatus'); if (status) { status.className = 'muted'; status.textContent = 'Buscando respuesta en el portal…'; }
    const form = await api('/api/portal/formularios/' + id + '/buscar', body({}));
    await afRefresh();
    if (form.estado === 'recibido') {
        if (review || !status) { ppl.af.review = form; afRepaint(); }
        else { const s = $('afStatus'); s.className = 'ok-green'; s.textContent = '✓ El artista respondió. Tocá «Revisar e importar».'; }
    } else if ($('afStatus')) {
        $('afStatus').className = 'muted';
        $('afStatus').textContent = form.estado === 'vencido' ? 'Venció sin respuesta. Podés crear un enlace nuevo.' : 'Todavía no respondió.';
    }
}
async function afClose(id, imported) {
    if (!imported && !await appConfirm({title: 'Anular pedido', message: '¿Anular este enlace?', detail: 'El artista ya no va a poder abrirlo.', confirmLabel: 'Anular', danger: true})) return;
    await api('/api/portal/formularios/' + id + '/cerrar', body({importado: !!imported}));
    await afRefresh(); afRefreshAlerts().catch(() => {});
}
// Historial: lo que mandó el artista en un pedido ya importado, de solo lectura.
async function afHistory(id) {
    const form = await api('/api/portal/formularios/' + id);
    ppl.af.review = {...form, historial: true}; afRepaint();
}
// Revisión: cada dato del artista se compara con la ficha y se elige cuál importar.
function afRows(form) {
    const d = ppl.wizard.data, r = form.respuesta, p = r.proyecto || {}, rows = [], place = r.con_proyecto === false ? (r.ubicacion || {}) : p;
    const add = (group, label, path, current, incoming) => {
        incoming = String(incoming || '').trim(); current = String(current || '').trim();
        if (!incoming || incoming === current) return;
        rows.push({group, label, path, current, incoming, use: !current});
    };
    if (r.con_proyecto !== false) add('Proyecto', 'Nombre artístico', 'nombre', d.nombre, p.nombre);
    add('Proyecto', 'Tipo', 'tipo_proyecto', d.tipo_proyecto, PROJECT_TYPES.includes(p.tipo_proyecto) ? p.tipo_proyecto : '');
    add('Proyecto', 'Género', 'genero', d.genero, stdNormalize('genero', p.genero));
    add('Proyecto', 'País de residencia', 'pais', d.pais, stdNormalize('pais', place.pais));
    add('Proyecto', 'Provincia', 'provincia', d.provincia, stdNormalize('provincia', place.provincia));
    add('Proyecto', 'Localidad', 'localidad', d.localidad, stdOne('localidad', place.localidad));
    add('Proyecto', 'Sello', 'sello', d.sello, p.sello);
    add('Proyecto', 'Biografía', 'bio', d.bio, p.bio);
    // Foto: el logo del proyecto o, si no mandó, la foto de la persona (un músico solo no tiene logo de proyecto).
    const photo = p.imagen || (r.personas || []).find(x => x.foto)?.foto || '';
    if (photo && photo !== d.imagen) rows.push({group: 'Proyecto', label: p.imagen ? 'Foto o logo' : 'Foto', path: 'imagen', current: d.imagen ? '(tiene foto)' : '', incoming: photo, use: !d.imagen, image: true});
    for (const [key, value] of Object.entries(r.plataformas || {})) add('Plataformas', PLATFORM_LABELS[key] || key, 'plataformas.' + key, d.plataformas[key], value);
    if (r.primer_lanzamiento && !d.primer_lanzamiento) rows.push({group: 'Plataformas', label: 'Primer lanzamiento', path: 'primer_lanzamiento', current: 'No', incoming: 'Sí', use: true});
    // Si no completó el contacto, se propone el de la persona (el portal y las invitaciones usan este mail y WhatsApp).
    const lead = (r.personas || [])[0] || {};
    const contact = {nombre: r.contacto?.nombre || (r.personas?.length === 1 ? lead.nombre : ''), whatsapp: r.contacto?.whatsapp || lead.telefono, email: r.contacto?.email || lead.email};
    for (const key of ['nombre', 'whatsapp', 'email']) add('Contacto', {nombre: 'Persona de contacto', whatsapp: 'WhatsApp', email: 'Mail'}[key], 'contacto.' + key, d.contacto[key], contact[key]);
    for (const key of ['manager_nombre', 'manager_telefono', 'manager_email']) add('Contacto', {manager_nombre: 'Mánager', manager_telefono: 'Teléfono del mánager', manager_email: 'Mail del mánager'}[key], 'contacto.' + key, d.contacto[key], r.contacto?.[key]);
    (r.personas || []).forEach((person, i) => {
        const match = d.personas.find(x => stdKey(x.nombre) === stdKey(person.nombre));
        const fields = {nombre_legal: 'Nombre legal', cuit: 'CUIT / CUIL', nacionalidad: 'Nacionalidad', email: 'Mail', telefono: 'Teléfono', instrumentos: 'Instrumentos',
            sadaic_estado: '¿SADAIC?', sadaic: 'N.º SADAIC', ipi: 'IPI', aadi_estado: '¿AADI?', aadi: 'N.º AADI', capif: 'N.º CAPIF'};
        if (!match) { rows.push({group: 'Personas', label: 'Persona nueva', path: 'persona.' + i, current: '', incoming: person.nombre + (person.roles?.length ? ' · ' + person.roles.join(', ') : ''), use: true}); return; }
        const norm = (k, v) => k === 'nacionalidad' ? stdNormalize('pais', v) : k === 'instrumentos' ? stdNormalize('instrumento', v, true) : v;
        for (const [k, label] of Object.entries(fields)) add('Personas', `${match.nombre} · ${label}`, `persona.${i}.${k}`, match[k], norm(k, person[k]));
        const roles = (person.roles || []).filter(r => PERSON_ROLES.includes(r) && !match.roles.includes(r));
        if (roles.length) rows.push({group: 'Personas', label: `${match.nombre} · Roles`, path: `persona.${i}.roles`, current: match.roles.join(', '), incoming: [...match.roles, ...roles].join(', '), use: true});
    });
    return rows;
}
function afReviewPanel() {
    const form = ppl.af.review;
    form.rows ||= afRows(form);
    const when = form.recibido ? new Date(form.recibido).toLocaleString('es-AR', {dateStyle: 'medium', timeStyle: 'short'}) : '';
    if (form.historial) return afHistoryPanel(form, when);
    return `<div class="avx-cardhead"><strong>Revisá lo que mandó el artista</strong><span class="muted">${when ? 'Recibido el ' + esc(when) + '. ' : ''}Marcá lo que querés pasar a la ficha.
        Lo que ya tenías y no coincide queda sin marcar: revisalo antes de reemplazar.</span></div>
      ${form.rows.length ? `<table class="mk-table af-table"><thead><tr><th></th><th>Dato</th><th>En la ficha</th><th>Mandó el artista</th></tr></thead><tbody>
        ${form.rows.map((row, i) => `<tr><td><input type="checkbox" ${row.use ? 'checked' : ''} onchange="ppl.af.review.rows[${i}].use=this.checked" aria-label="Importar ${esc(row.label)}"></td>
          <td><small class="muted">${esc(row.group)}</small><br>${esc(row.label)}</td><td>${row.current ? esc(row.current) : '<span class="muted">vacío</span>'}</td>
          <td>${row.image ? `<img class="af-photo" src="${row.incoming}" alt="Foto enviada">` : esc(row.incoming)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="ok-green">✓ Todo lo que mandó ya está en la ficha.</p>'}
      <div class="row-tight"><button class="btn-primary" onclick="afImport().catch(report)">Importar lo marcado</button>
        <button class="alt" onclick="ppl.af.review=null;afRepaint()">Volver</button></div>`;
}
async function afImport() {
    const form = ppl.af.review, d = ppl.wizard.data, people = form.respuesta.personas || [];
    for (const row of form.rows.filter(r => r.use)) {
        const parts = row.path.split('.');
        if (parts[0] === 'plataformas' || parts[0] === 'contacto') d[parts[0]][parts[1]] = row.incoming;
        else if (parts[0] === 'primer_lanzamiento') d.primer_lanzamiento = true;
        else if (parts[0] === 'persona') {
            const incoming = people[Number(parts[1])];
            if (parts.length === 2) d.personas.push({...incoming, nacionalidad: stdNormalize('pais', incoming.nacionalidad), instrumentos: stdNormalize('instrumento', incoming.instrumentos, true),
                roles: (incoming.roles || []).filter(r => PERSON_ROLES.includes(r))});
            else {
                const match = d.personas.find(x => stdKey(x.nombre) === stdKey(incoming.nombre));
                if (parts[2] === 'roles') match.roles = row.incoming.split(', ').filter(r => PERSON_ROLES.includes(r)); else match[parts[2]] = row.incoming;
            }
        } else d[parts[0]] = row.incoming;
    }
    d.personas = d.personas.filter(p => p.nombre);
    ppl.wizard.path = 'manual'; ppl.wizard.step = 0;
    await saveWizard(true);
    await api('/api/portal/formularios/' + form.id + '/cerrar', body({importado: true})).catch(error => notify('Se importó, pero no se pudo borrar del portal: ' + error.message));
    ppl.af.review = null; ppl.af.loadedFor = null;
    notify('Datos del artista importados. Revisá la ficha y guardá si cambiás algo.');
}
function afHistoryPanel(form, when) {
    const r = form.respuesta || {}, p = r.proyecto || {}, place = r.con_proyecto === false ? (r.ubicacion || {}) : p;
    const kv = (label, value) => value ? `<div class="af-kv"><span class="muted">${esc(label)}</span><span>${esc(value)}</span></div>` : '';
    return `<div class="avx-cardhead"><strong>Respuesta del artista</strong><span class="muted">Recibida el ${esc(when || '—')}${form.actualizacion ? ' · pedido de actualización' : ''}. Registro de solo lectura.</span></div>
      ${r.con_proyecto === false ? '' : kv('Proyecto', [p.nombre, p.tipo_proyecto, p.genero].filter(Boolean).join(' · ')) + kv('Biografía', p.bio)}
      ${kv('Ubicación', [place.localidad, place.provincia, place.pais].filter(Boolean).join(', '))}
      ${(r.personas || []).map(x => kv(x.nombre, [x.nombre_legal, x.roles?.join(', '), x.email, x.telefono, x.instrumentos, x.sadaic && 'SADAIC ' + x.sadaic, x.ipi && 'IPI ' + x.ipi, x.aadi && 'AADI ' + x.aadi].filter(Boolean).join(' · '))).join('')}
      ${kv('Plataformas', Object.entries(r.plataformas || {}).map(([k, v]) => (PLATFORM_LABELS[k] || k) + ': ' + v).join(' · '))}
      ${kv('Contacto', [r.contacto?.nombre, r.contacto?.whatsapp, r.contacto?.email].filter(Boolean).join(' · '))}
      <div class="row-tight"><button class="alt" onclick="ppl.af.review=null;afRepaint()">Volver</button></div>`;
}

// ── Avisos de formularios: Inicio, Artistas y el menú ──
// Se revisa solo al abrir la app y cada 15 minutos si hay pedidos esperando; también con «Buscar respuestas» en Inicio.
const afAlerts = {pendientes: [], recibidos: []};
async function afRefreshAlerts() {
    Object.assign(afAlerts, await api('/api/portal/formularios/resumen'));
    const badge = $('sideArtistsCount');
    if (badge) { badge.hidden = !afAlerts.recibidos.length; badge.textContent = afAlerts.recibidos.length; }
    homeForms();
    if (trail.at(-1) === 'artistsPane' && !ppl.wizard) paintArtists();
}
async function afCheckAll(manual) {
    if (!manual && !afAlerts.pendientes.length) return;
    const before = new Set(afAlerts.recibidos.map(f => f.id));
    const result = await api('/api/portal/formularios/buscar-todas', body({}));
    await afRefreshAlerts();
    const fresh = afAlerts.recibidos.filter(f => !before.has(f.id));
    if (fresh.length) notify(`${[...new Set(fresh.map(f => f.artista))].join(', ')} ${fresh.length === 1 ? 'respondió' : 'respondieron'} el formulario: revisalo en Artistas.`);
    else if (manual) notify(result.revisados ? 'Todavía no hay respuestas nuevas.' : 'No hay formularios esperando respuesta.');
}
function afStateOf(artistId) {
    if (afAlerts.recibidos.some(f => f.artista_id === artistId)) return 'recibido';
    return afAlerts.pendientes.some(f => f.artista_id === artistId) ? 'pendiente' : '';
}
function homeForms() {
    const box = $('homeForms'); if (!box) return;
    const {pendientes, recibidos} = afAlerts;
    if (!pendientes.length && !recibidos.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<section class="card home-forms"><div class="section-head"><h2>Formularios de artistas</h2>
        <button class="mk-btn" onclick="afCheckAll(true).catch(report)">Buscar respuestas</button></div>
      ${recibidos.map(f => `<div class="home-form-row"><span class="ok-green">● Respondió</span><strong>${esc(f.artista)}</strong>
        <button class="btn-primary" onclick="afOpenFor('${f.artista_id}').catch(report)">Revisar e importar</button></div>`).join('')}
      ${pendientes.map(f => `<div class="home-form-row"><span class="warn-amber">○ Esperando</span><strong>${esc(f.artista)}</strong>
        <small class="muted">vence el ${esc(new Date(f.vence).toLocaleDateString('es-AR', {day: 'numeric', month: 'short'}))}</small></div>`).join('')}</section>`;
}
async function afOpenFor(artistId) {
    if (!ppl.list.length) ppl.list = await api('/api/artistas-rediseno');
    startWizard(artistId); ppl.wizard.path = 'form'; paintArtists();
}
setTimeout(() => afRefreshAlerts().then(() => afCheckAll(false)).catch(() => {}), 8000);
setInterval(() => afCheckAll(false).catch(() => {}), 15 * 60 * 1000);

// Tipo de proyecto: al pasar a Solista se conserva solo la primera persona (un solista es una persona).
function wizSetType(type) {
    readWizard();
    const d = ppl.wizard.data;
    d.tipo_proyecto = type;
    if (type === 'Solista') { d.personas = d.personas.slice(0, 1); if (!d.personas.length) d.personas.push({nombre: d.nombre, roles: ['Intérprete']}); ppl.wizard.open = 0; }
    paintArtists();
}
// Instrumentos: varios por persona, como chips. Se elige de la lista estándar o se escribe uno nuevo.
const wizInstrList = p => String(p.instrumentos || '').split(',').map(x => x.trim()).filter(Boolean);
function wizInstruments(p, i) {
    return `<div class="wz-instr">${wizInstrList(p).map((x, k) => `<span class="wz-chip on">${esc(x)} <button type="button" class="link" aria-label="Quitar ${esc(x)}" onclick="wizInstrRemove(${i},${k})">✕</button></span>`).join('')}
      <input class="wz-instr-in" placeholder="Agregar instrumento: guitarra clásica…" ${stdAttrs('instrumento')} onkeydown="if(event.key==='Enter'){event.preventDefault();wizInstrAdd(${i},this.value)}" onchange="wizInstrAdd(${i},this.value)"></div>`;
}
function wizInstrAdd(i, value) {
    const v = String(value || '').trim(); if (!v) return;
    readWizard();
    const p = ppl.wizard.data.personas[i], list = wizInstrList(p);
    if (!list.some(x => x.toLowerCase() === v.toLowerCase())) list.push(typeof stdNormalize === 'function' ? stdNormalize('instrumento', v) : v);
    p.instrumentos = list.join(', '); paintArtists();
    setTimeout(() => document.querySelectorAll('.wz-instr-in')[0]?.focus(), 0);
}
function wizInstrRemove(i, k) { readWizard(); const p = ppl.wizard.data.personas[i], list = wizInstrList(p); list.splice(k, 1); p.instrumentos = list.join(', '); paintArtists(); }
// Sumar a la banda un músico que ya tiene ficha (por ejemplo, un sesionista).
async function wizPickMusician() {
    readWizard();
    const d = ppl.wizard.data, taken = new Set(d.personas.map(p => p.artista_id).filter(Boolean));
    const options = ppl.list.filter(a => a.tipo_proyecto === 'Solista' && a.id !== ppl.wizard.id && !taken.has(a.id));
    if (!options.length) throw Error('No hay otros músicos registrados. Agregá un integrante nuevo.');
    formDialog('Sumar un músico registrado', `<label>Músico<select name="id">${options.map(a => `<option value="${a.id}">${esc(a.nombre)}${a.personas?.[0]?.instrumentos ? ' · ' + esc(a.personas[0].instrumentos) : ''}</option>`).join('')}</select></label>`, async data => {
        const a = ppl.list.find(x => x.id === data.id), p = a.personas?.[0] || {};
        d.personas.push({...p, nombre: p.nombre || a.nombre, roles: p.roles?.length ? p.roles : ['Intérprete'], artista_id: a.id});
        ppl.wizard.open = d.personas.length - 1; paintArtists();
    });
}

// Tipo de registro: lo elige el productor antes de generar el formulario (el artista no lo cambia).
// Solista: un enlace. Banda, dúo, agrupación…: un enlace individual por integrante; se importan a medida que responden.
function afMembers(d) {
    if (!ppl.af.members || ppl.af.membersFor !== ppl.wizard.id) {
        ppl.af.membersFor = ppl.wizard.id;
        ppl.af.members = (d.personas || []).filter(p => p.nombre).map(p => ({nombre: p.nombre, email: p.email || '', on: true}));
        if (!ppl.af.members.length) ppl.af.members.push({nombre: '', email: '', on: true});
    }
    return ppl.af.members;
}
function afTypePicker(d) {
    const tipo = ppl.af.tipo || d.tipo_proyecto || 'Solista';
    const members = tipo === 'Solista' ? [] : afMembers(d);
    return `<div class="wz-f wide"><span>Tipo de registro (no lo modifica quien recibe el formulario)</span><div class="wz-chips">${PROJECT_TYPES.map(t => `<button type="button" class="wz-chip ${tipo === t ? 'on' : ''}" onclick="ppl.af.tipo='${t}';afRepaint()">${t}</button>`).join('')}</div></div>
      ${tipo === 'Solista' ? '<p class="insp-help">El artista recibe un formulario con sus datos individuales, plataformas y contacto del mánager.</p>' : `<div class="af-members"><span class="avx-lbl">Integrantes que reciben su formulario</span>
        ${members.map((m, i) => `<div class="row-tight af-member"><input type="checkbox" ${m.on ? 'checked' : ''} onchange="ppl.af.members[${i}].on=this.checked" aria-label="Enviar a ${esc(m.nombre || 'integrante')}">
          <input value="${esc(m.nombre)}" placeholder="Nombre del integrante" oninput="ppl.af.members[${i}].nombre=this.value"><input value="${esc(m.email)}" placeholder="Mail (opcional)" type="email" oninput="ppl.af.members[${i}].email=this.value"></div>`).join('')}
        <button class="link" onclick="ppl.af.members.push({nombre:'',email:'',on:true});afRepaint()">+ Otro integrante</button>
        <p class="insp-help">Cada integrante completa sus datos individuales. Las plataformas que cargue uno aparecen solas en los formularios del resto. Vas importando a medida que responden.</p></div>`}`;
}
