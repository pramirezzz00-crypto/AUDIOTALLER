// Presupuestos: bloques de ítems, monedas, validez, resumen y PDF con el logo del estudio.
const bud = {list: [], sel: null, doc: null, calc: null, tpl: null, opts: null, timer: null, saving: null};
const BUD_STATES = {Borrador: '', Enviado: 'sent', Aceptado: 'ok', 'Aceptado parcialmente': 'sent', 'Ajuste pedido': 'sent', Rechazado: 'bad', Ejecutado: 'ok'};
const budMoney = (v, cur) => (Number(v) || 0).toLocaleString('es-AR', {maximumFractionDigits: 2}).replace(/\./g, '\u202f') + '\u00a0' + cur;
const budConv = (v, from, to, rate) => from === to ? v : !rate ? 0 : from === 'USD' ? v * rate : v / rate;

async function renderBudgetsPane(selectId) {
    const root = $('budgetsPane');
    [bud.tpl, bud.opts] = await Promise.all([bud.tpl || api('/api/presupuestos/plantilla'), api('/api/presupuestos/opciones')]);
    bud.list = (await api('/api/presupuestos')).presupuestos;
    if (selectId) bud.sel = selectId;
    if (!bud.list.some(b => b.id === bud.sel)) bud.sel = bud.list[0]?.id || null;
    if (bud.sel) { const r = await api('/api/presupuestos/' + bud.sel); bud.doc = r.presupuesto; bud.calc = r.calculo; bud.songs = r.canciones; bud.scope = r.alcance_texto; }
    else bud.doc = null;
    root.innerHTML = `<div class="bud-layout">
      <aside class="pl-side bud-side"><div class="pl-side-head"><span class="eyebrow">Presupuestos</span><button class="link" onclick="newBudget().catch(report)">+ Nuevo</button></div>
        ${bud.list.map(b => `<div class="bud-item-wrap"><button class="pl-item bud-item ${b.id === bud.sel ? 'is-on' : ''}" onclick="renderBudgetsPane('${b.id}').catch(report)">
          <span><strong>${esc(b.titulo)}</strong><small>${esc(b.cliente || 'Sin cliente')} · N.° ${esc(b.numero)}</small><small>${esc(b.alcance)}</small>
          <small class="bud-row"><span class="bud-state ${BUD_STATES[b.estado]}">${esc(b.estado)}</span><b>${budMoney(b.total, b.moneda)}</b></small></span></button>
          <button class="bud-item-del" title="Mover a la Papelera" aria-label="Borrar ${esc(b.titulo)}" onclick="budDelete('${b.id}').catch(report)">−</button></div>`).join('')
          || '<p class="muted">Todavía no hay presupuestos. Creá el primero con «+ Nuevo».</p>'}</aside>
      <section class="bud-main" id="budMain">${bud.doc ? budEditor() : `<div class="bud-empty"><h1>Presupuestos</h1><p class="muted">Armá el presupuesto de una canción, un disco o una cantidad de canciones: locaciones, personal técnico y artístico, soporte, catering y postproducción. Al final descargás el PDF con el logo de tu estudio.</p><button class="btn-primary" onclick="newBudget().catch(report)">+ Nuevo presupuesto</button></div>`}</section></div>`;
    if (bud.doc) bindBudget();
}
async function newBudget() {
    const r = await api('/api/presupuestos', body({}));
    await renderBudgetsPane(r.id);
}

function budEditor() {
    const d = bud.doc, o = bud.opts, s = d.alcance;
    const cur = d.moneda;
    return `<header class="bud-head"><div class="bud-title"><span class="eyebrow">Presupuesto N.° <input class="inline-input bud-num" data-f="numero" value="${esc(d.numero)}"></span>
        <input class="bud-h1" data-f="titulo" value="${esc(d.titulo)}" placeholder="Nombre del presupuesto" aria-label="Nombre del presupuesto">
        <div class="bud-meta"><label>Artista / cliente <input data-f="cliente" list="budArtists" value="${esc(d.cliente)}" placeholder="Nombre del artista"></label>
          <datalist id="budArtists">${o.artistas.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
          <label>Artista asociado <select data-f="artista_id"><option value="">— Ninguno —</option>${(o.artistas_det || []).map(a => `<option value="${a.id}" ${a.id === d.artista_id ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>
          <label>Estado <select data-f="estado">${bud.tpl.estados.map(x => `<option ${x === d.estado ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div></div>
      <div class="bud-actions"><button class="mk-btn" onclick="budShareDialog()">${d.portal?.id ? 'Reenviar por el portal' : 'Enviar por el portal'}</button><button class="btn-primary" onclick="budPdf().catch(report)">${PDF_ICON}Descargar PDF</button>
        <details class="menu"><summary class="menu-button">Más</summary><div class="menu-list"><button onclick="budSavePdf().catch(report)">Guardar PDF en la biblioteca</button>
          <button onclick="budOpenFolder(bud.sel).catch(report)">Abrir carpeta del presupuesto</button><button onclick="budDuplicate().catch(report)">Duplicar</button>
          <button class="menu-danger" onclick="budDelete().catch(report)">Borrar presupuesto</button></div></details></div></header>
      <div class="bud-body"><div class="bud-col">
        <section class="card bud-card"><h3>¿Qué se presupuesta?</h3>
          <div class="seg" id="budScope">${[['cancion', 'Una canción'], ['disco', 'Un disco'], ['audiovisual', 'Audiovisual'], ['cantidad', 'Cantidad de canciones']].map(([k, l]) => `<button type="button" class="${s.tipo === k ? 'is-on' : ''}" data-scope="${k}">${l}</button>`).join('')}</div>
          <div class="bud-scope-pick">${s.tipo === 'cancion' ? `<select data-f="alcance.cancion_id"><option value="">Elegí la canción…</option>${o.canciones.map(c => `<option value="${c.id}" ${c.id === s.cancion_id ? 'selected' : ''}>${esc(c.titulo)} · ${esc(c.artista)}${c.disco ? ' · ' + esc(c.disco) : ''}</option>`).join('')}</select>`
            : s.tipo === 'disco' ? `<select data-f="alcance.disco_id"><option value="">Elegí el disco…</option>${o.discos.map(c => `<option value="${c.id}" ${c.id === s.disco_id ? 'selected' : ''}>${esc(c.nombre)} · ${esc(c.artista)} · ${c.canciones} canc.</option>`).join('')}</select>`
            : s.tipo === 'audiovisual' ? `<select data-f="alcance.audiovisual_id"><option value="">Elegí el audiovisual…</option>${(o.audiovisuales || []).map(v => `<option value="${v.id}" ${v.id === s.audiovisual_id ? 'selected' : ''}>${esc(v.nombre)} · ${esc(v.plantilla)}</option>`).join('')}</select>`
            : `<label class="bud-inline">Cantidad de canciones <input type="number" min="1" max="200" data-f="alcance.cantidad" value="${s.cantidad}"></label>`}
            <p class="insp-help" id="budScopeText">${esc(bud.scope)} · los ítems marcados «× canción» se multiplican por ${bud.songs}.</p></div></section>
        <section class="card bud-card"><h3>Monedas</h3><div class="bud-cur">
          <label>Cargo los valores en <select data-f="moneda">${['USD', 'ARS'].map(c => `<option ${c === d.moneda ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>Cotización: 1 USD = <input type="number" min="0" step="0.01" data-f="cotizacion" value="${d.cotizacion || ''}" placeholder="opcional"> ARS</label>
          <label>Fuente <input data-f="cotizacion_fuente" value="${esc(d.cotizacion_fuente)}" placeholder="Ej.: dólar oficial BNA"></label>
          <label>El PDF muestra <select data-f="moneda_pdf">${['USD', 'ARS'].map(c => `<option ${c === d.moneda_pdf ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>Se paga en <select data-f="moneda_pago">${['USD', 'ARS'].map(c => `<option ${c === d.moneda_pago ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div></section>
        ${d.bloques.map((b, bi) => budBlock(b, bi, cur)).join('') || '<section class="card bud-card bud-empty-blocks"><p class="muted">Todavía no hay bloques. Sumá los que necesites con «Agregar bloques predefinidos» (Locaciones, Mezcla, Mastering, Beat…) o creá uno propio.</p></section>'}
        <div class="bud-add-block"><button class="mk-btn" onclick="budAddBlock().catch(report)">+ Agregar bloque</button><button class="btn-primary" onclick="budAddPresets()">+ Agregar bloques predefinidos</button><span class="insp-help">Un bloque propio: por ejemplo «Arreglos» o «Gastos de viaje».</span></div>
        ${d.archivos?.length ? `<section class="card bud-card"><h3>PDF guardados en la biblioteca</h3>${d.archivos.slice(0, 6).map(a => `<div class="bud-file"><code title="${esc(a)}">${esc(a.split(/[\\/]/).pop())}</code></div>`).join('')}
          <button class="mk-btn" onclick="budOpenFolder(bud.sel).catch(report)">Abrir carpeta</button></section>` : ''}
        ${budPortalCard()}
        ${budPaymentsCard()}
        <section class="card bud-card"><h3>Plan de trabajo <small class="muted">opcional · sale en el PDF</small></h3>
          <textarea data-f="plan" rows="5" placeholder="Sesión 1: guitarra, bajo y piano…">${esc(d.plan)}</textarea>
          <button class="mk-btn" onclick="budSuggestPlan()">Sugerir un plan a partir de los ítems</button></section>
        <section class="card bud-card"><h3>Notas</h3><textarea data-f="notas" rows="3">${esc(d.notas)}</textarea></section>
      </div><aside class="bud-summary card" id="budSummary">${budSummary()}</aside></div>
      <datalist id="budSuggest">${Object.values(bud.tpl.sugerencias).flat().map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
}
function budBlock(b, bi, cur) {
    const letter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[bi % 26];
    return `<section class="card bud-card bud-block" data-block="${bi}"><div class="bud-block-head"><span class="bud-letter">${letter}</span>
        <input class="bud-block-title" data-b="${bi}" data-bf="titulo" value="${esc(b.titulo)}" aria-label="Nombre del bloque">
        <span class="bud-block-total mono" id="budBT${bi}">${budMoney(bud.calc?.bloques[bi]?.total ?? 0, cur)}</span>
        <button class="lyr-mini" title="Subir bloque" onclick="budMoveBlock(${bi},-1)" ${bi ? '' : 'disabled'}>↑</button><button class="lyr-mini" title="Bajar bloque" onclick="budMoveBlock(${bi},1)" ${bi < bud.doc.bloques.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="lyr-mini" title="Quitar bloque" onclick="budRemoveBlock(${bi})">✕</button></div>
      <div class="bud-items"><div class="bud-row-h"><span>Concepto</span><span>Valor (${cur})</span><span>Cantidad</span><span>Unidad</span><span title="Multiplica por la cantidad de canciones">× canción</span><span>Total</span><span></span></div>
        ${b.items.map((it, ii) => `<div class="bud-row-i"><input list="budSuggest" data-b="${bi}" data-i="${ii}" data-if="concepto" value="${esc(it.concepto)}" placeholder="Concepto">
          <input type="number" min="0" step="0.01" data-b="${bi}" data-i="${ii}" data-if="valor" value="${it.valor}">
          <input type="number" min="0" step="0.5" data-b="${bi}" data-i="${ii}" data-if="cantidad" value="${it.cantidad}">
          <select data-b="${bi}" data-i="${ii}" data-if="unidad">${bud.tpl.unidades.map(u => `<option ${u === it.unidad ? 'selected' : ''}>${u}</option>`).join('')}</select>
          <label class="bud-check"><input type="checkbox" data-b="${bi}" data-i="${ii}" data-if="por_cancion" ${it.por_cancion ? 'checked' : ''}></label>
          <span class="mono bud-it-total" id="budIT${bi}_${ii}">${budMoney(bud.calc?.bloques[bi]?.items[ii]?.total ?? 0, cur)}</span>
          <span class="bud-item-act"><select class="bud-move" title="Mover a otro bloque" onchange="budMoveItem(${bi},${ii},this.value)"><option value="">⇄</option>${bud.doc.bloques.map((x, xi) => xi === bi ? '' : `<option value="${xi}">${esc(x.titulo)}</option>`).join('')}</select>
            <button class="lyr-mini" title="Quitar ítem" onclick="budRemoveItem(${bi},${ii})">✕</button></span></div>`).join('')}</div>
      <div class="bud-block-foot"><button class="mk-btn" onclick="budAddItem(${bi})">+ Ítem</button>
        ${(bud.tpl.sugerencias[b.id] || []).filter(x => !b.items.some(i => i.concepto === x)).slice(0, 5).map(x => `<button class="rn-chip" onclick="budAddItem(${bi},${esc(JSON.stringify(x))})">+ ${esc(x)}</button>`).join('')}</div></section>`;
}
function budSummary() {
    const d = bud.doc, c = bud.calc, cur = d.moneda, other = cur === 'USD' ? 'ARS' : 'USD';
    const pdf = v => budMoney(budConv(v, cur, d.moneda_pdf, d.cotizacion), d.moneda_pdf);
    return `<h3>Resumen</h3><div class="bud-sum-rows">${c.bloques.map((b, i) => `<div><span>${i + 1}. ${esc(b.titulo)}</span><b class="mono">${budMoney(b.total, cur)}</b></div>`).join('')}</div>
      <div class="bud-sum-line"><span>Subtotal</span><b class="mono">${budMoney(c.subtotal, cur)}</b></div>
      <label class="bud-sum-line">Descuento <span><input type="number" min="0" max="100" step="0.5" data-f="descuento" value="${d.descuento}"> %</span></label>
      <label class="bud-sum-line"><input class="bud-tax-name" data-f="impuesto_nombre" value="${esc(d.impuesto_nombre)}"> <span><input type="number" min="0" max="100" step="0.5" data-f="impuesto" value="${d.impuesto}"> %</span></label>
      <div class="bud-total"><span>Total</span><b class="mono">${budMoney(c.total, cur)}</b></div>
      <p class="insp-help">${d.cotizacion ? `≈ ${budMoney(budConv(c.total, cur, other, d.cotizacion), other)} · ` : ''}en el PDF: <b>${d.moneda_pdf !== cur && !d.cotizacion ? 'cargá la cotización para mostrarlo en ' + d.moneda_pdf : pdf(c.total)}</b></p>
      <label class="bud-sum-line">Adelanto para reservar <span><input type="number" min="0" max="100" step="5" data-f="adelanto" value="${d.adelanto}"> %</span></label>
      <p class="insp-help">${d.adelanto ? 'Adelanto: ' + pdf(c.adelanto) : 'Sin adelanto'}</p>
      <div class="bud-validity"><label class="check"><input type="checkbox" data-f="validez.mostrar" ${d.validez.mostrar ? 'checked' : ''}> Imprimir período de validez</label>
        <label class="bud-inline">Válido por <input type="number" min="1" max="365" data-f="validez.dias" value="${d.validez.dias}" ${d.validez.mostrar ? '' : 'disabled'}> días</label></div>
      <button class="btn-primary bud-pdf" onclick="budPdf().catch(report)">${PDF_ICON}Descargar PDF</button>
      <p class="insp-help" id="budSaved">Los cambios se guardan solos.</p>`;
}

function setPath(obj, path, value) { const keys = path.split('.'); let o = obj; keys.slice(0, -1).forEach(k => o = o[k]); o[keys.at(-1)] = value; }
function bindBudget() {
    const main = $('budMain');
    main.oninput = main.onchange = event => {
        const el = event.target;
        const val = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
        if (el.dataset.f) {
            setPath(bud.doc, el.dataset.f, val);
            if (el.dataset.f === 'validez.mostrar') document.querySelector('[data-f="validez.dias"]').disabled = !val;
            if (['moneda', 'alcance.cancion_id', 'alcance.disco_id', 'alcance.audiovisual_id', 'artista_id'].includes(el.dataset.f) && event.type === 'change') return budSave(true);
        } else if (el.dataset.if) bud.doc.bloques[el.dataset.b].items[el.dataset.i][el.dataset.if] = val;
        else if (el.dataset.bf) bud.doc.bloques[el.dataset.b][el.dataset.bf] = val;
        else return;
        budSave(false);
    };
    main.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { bud.doc.alcance.tipo = b.dataset.scope; budSave(true); });
}
function budSave(rerender) {
    clearTimeout(bud.timer);
    $('budSaved') && ($('budSaved').textContent = 'Guardando…');
    bud.timer = setTimeout(async () => {
        try {
            const r = await api('/api/presupuestos/' + bud.sel, body(bud.doc));
            bud.calc = r.calculo; bud.songs = r.canciones; bud.scope = r.alcance_texto;
            if (rerender) { $('budMain').innerHTML = budEditor(); bindBudget(); }
            else budRefreshNumbers();
            const item = document.querySelector(`.bud-item.is-on`);
            if (item) { item.querySelector('strong').textContent = bud.doc.titulo; const smalls = item.querySelectorAll('small'); smalls[0].textContent = (bud.doc.cliente || 'Sin cliente') + ' · N.° ' + bud.doc.numero; smalls[1].textContent = r.alcance_texto; item.querySelector('.bud-row b').textContent = budMoney(r.calculo.total, bud.doc.moneda); item.querySelector('.bud-state').textContent = bud.doc.estado; item.querySelector('.bud-state').className = 'bud-state ' + BUD_STATES[bud.doc.estado]; }
            $('budSaved') && ($('budSaved').textContent = 'Guardado ✓');
        } catch (error) { report(error); $('budSaved') && ($('budSaved').textContent = 'No se pudo guardar: ' + error.message); }
    }, rerender ? 0 : 450);
}
function budRefreshNumbers() {
    const cur = bud.doc.moneda;
    bud.calc.bloques.forEach((b, bi) => { const t = $('budBT' + bi); if (t) t.textContent = budMoney(b.total, cur); b.items.forEach((it, ii) => { const n = $(`budIT${bi}_${ii}`); if (n) n.textContent = budMoney(it.total, cur); }); });
    const active = document.activeElement, inSummary = $('budSummary').contains(active), key = active?.dataset?.f;
    $('budSummary').innerHTML = budSummary();
    if (inSummary && key) { const again = $('budSummary').querySelector(`[data-f="${key}"]`); if (again) { again.focus(); if (again.type === 'text') again.setSelectionRange(again.value.length, again.value.length); } }
    const t = $('budScopeText'); if (t) t.textContent = `${bud.scope} · los ítems marcados «× canción» se multiplican por ${bud.songs}.`;
}
function budStructural() {
    const y = $('budMain')?.scrollTop;
    $('budMain').innerHTML = budEditor(); bindBudget();
    if (y != null) $('budMain').scrollTop = y;
    budSave(true);
}
function budAddItem(bi, concept = '') { bud.doc.bloques[bi].items.push({concepto: concept, valor: 0, cantidad: 1, unidad: 'UN', por_cancion: false}); budStructural(); }
function budRemoveItem(bi, ii) {
    const bid = bud.sel, [removed] = bud.doc.bloques[bi].items.splice(ii, 1); budStructural();
    atUndo.push({label: `Se quitó «${removed.concepto || 'el ítem'}»`, undo: () => { if (bud.sel === bid) { bud.doc.bloques[bi].items.splice(ii, 0, removed); budStructural(); } },
        redo: () => { if (bud.sel === bid) { bud.doc.bloques[bi].items.splice(ii, 1); budStructural(); } }});
}
function budMoveItem(bi, ii, target) { if (target === '') return; const [it] = bud.doc.bloques[bi].items.splice(ii, 1); bud.doc.bloques[Number(target)].items.push(it); budStructural(); }
async function budAddBlock() { const name = await appPrompt({title: 'Bloque nuevo', message: 'Nombre del bloque', value: 'Producción'}); if (!name) return; bud.doc.bloques.push({id: name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 20) || 'otros', titulo: name, items: []}); budStructural(); }
async function budRemoveBlock(bi) {
    const b = bud.doc.bloques[bi];
    if (b.items.length && !await appConfirm({title: 'Quitar bloque', message: `¿Quitar «${b.titulo}» y sus ${b.items.length} ítems?`, confirmLabel: 'Quitar bloque'})) return;
    const bid = bud.sel, [removed] = bud.doc.bloques.splice(bi, 1); budStructural();
    atUndo.push({label: `Se quitó el bloque «${removed.titulo}»`, undo: () => { if (bud.sel === bid) { bud.doc.bloques.splice(bi, 0, removed); budStructural(); } },
        redo: () => { if (bud.sel === bid) { bud.doc.bloques.splice(bi, 1); budStructural(); } }});
}
function budMoveBlock(bi, dir) { const list = bud.doc.bloques; [list[bi], list[bi + dir]] = [list[bi + dir], list[bi]]; budStructural(); }
function budSuggestPlan() {
    const artists = bud.doc.bloques.flatMap(b => b.items).filter(i => /ista$|ero$|coros|vientos|perc/i.test(i.concepto)).map(i => i.concepto.toLowerCase());
    const lines = ['1. Preproducción: escucha del demo, definición de forma, tonalidad y tempo; maqueta de referencia.',
        `2. Grabación: ${artists.length ? 'sesiones con ' + artists.join(', ') : 'sesiones de instrumentos y voces'}.`,
        '3. Edición y mezcla: entrega de primera versión y una ronda de devoluciones por el Portal del artista.',
        '4. Mastering y entrega de archivos finales (WAV y MP3).'];
    bud.doc.plan = lines.join('\n');
    budStructural();
}
async function budPdf() {
    clearTimeout(bud.timer);
    await api('/api/presupuestos/' + bud.sel, body(bud.doc));
    const url = '/api/presupuestos/' + bud.sel + '.pdf';
    if (typeof openPdf === 'function' && window.pywebview?.api?.open_pdf) return openPdf(url, 'Presupuesto.pdf');
    const a = document.createElement('a'); a.href = url; a.download = ''; document.body.append(a); a.click(); a.remove();
}
async function budDuplicate() { const r = await api('/api/presupuestos/' + bud.sel + '/duplicar', {method: 'POST'}); await renderBudgetsPane(r.id); notify('Presupuesto duplicado.'); }
async function budDelete(id = bud.sel) {
    const item = bud.list.find(b => b.id === id) || bud.doc;
    const full = id === bud.sel ? bud.doc : (await api('/api/presupuestos/' + id)).presupuesto;
    const live = full?.portal?.id && !full.portal.retirado;
    if (!await appConfirm({title: 'Borrar presupuesto', message: `¿Mover «${item.titulo}» a la Papelera?`,
        detail: (live ? 'Está en el portal: primero se retira y deja de verlo el artista. ' : '') + 'Lo podés recuperar con Ctrl+Z o desde la Papelera.', confirmLabel: 'Mover a la Papelera'})) return;
    clearTimeout(bud.timer);
    if (live) await api('/api/presupuestos/' + id + '/retirar', body({}));
    const r = await api('/api/presupuestos/' + id + '/borrar', {method: 'POST'});
    if (bud.sel === id) bud.sel = null;
    await renderBudgetsPane();
    // Ctrl+Z lo trae de vuelta (deshacer general, ver undo.js); también se restaura desde la Papelera.
}

// «Agregar bloques predefinidos»: elegís cuáles sumar (Locaciones, Personal técnico, Beat / Instrumental, Mezcla, Mastering…).
function budAddPresets() {
    const have = new Set(bud.doc.bloques.map(b => b.id));
    formDialog('Agregar bloques predefinidos', `<p class="muted">Cada bloque llega con ítems de ejemplo que podés editar o quitar.</p>
      <div class="bud-presets">${bud.tpl.predefinidos.map((b, i) => `<label class="chk"><input type="checkbox" data-preset="${i}" ${have.has(b.id) ? 'disabled' : ''}> ${esc(b.titulo)}
        <small class="muted">${have.has(b.id) ? 'ya está en el presupuesto' : esc(b.items.map(x => x.concepto).join(', '))}</small></label>`).join('')}</div>`, async () => {
        const picked = [...$('iterationForm').querySelectorAll('[data-preset]:checked')].map(x => bud.tpl.predefinidos[Number(x.dataset.preset)]);
        if (!picked.length) throw Error('Elegí al menos un bloque.');
        bud.doc.bloques.push(...JSON.parse(JSON.stringify(picked)));
        budStructural();
    });
    $('iterationSubmit').textContent = 'Agregar';
}
async function budSavePdf() {
    clearTimeout(bud.timer);
    await api('/api/presupuestos/' + bud.sel, body(bud.doc));
    const r = await api('/api/presupuestos/' + bud.sel + '/guardar-pdf', body({}));
    notify('PDF guardado en ' + r.ruta);
    await renderBudgetsPane(bud.sel);
}
async function budOpenFolder(id) { await api('/api/presupuestos/carpeta', body(id ? {id} : {})); }
// Configuración: acceso a la carpeta donde AudioTaller guarda los presupuestos.
function budgetsCardHtml() {
    return `<section class="card upd-card" aria-labelledby="budCardTitle"><div><div class="eyebrow">Presupuestos</div><h2 id="budCardTitle">Carpeta de presupuestos</h2>
      <p class="muted">Los PDF que guardás desde un presupuesto van a la carpeta de su canción, disco o artista asociado (subcarpeta «Presupuestos»). Los que no tienen asociación van a la carpeta general de AudioTaller.</p></div>
      <div class="mig-card-actions"><button class="mk-btn" onclick="budOpenFolder().catch(report)">Abrir carpeta general de presupuestos</button><button class="mk-btn" onclick="go('budgetsPane')">Ir a Presupuestos</button></div></section>`;
}

// ── Envío por el Portal del artista ──
// Cada destinatario (el artista o cada integrante de la banda) entra con su correo y responde: acepta, rechaza o pide un ajuste.
const BUD_DECISION = {aceptado: ['Aceptó', 'ok'], rechazado: ['Rechazó', 'bad'], ajuste: ['Pidió un ajuste', 'sent']};
function budPortalCard() {
    const p = bud.doc.portal;
    if (!p?.id) return '';
    const rev = p.revision || 1, answers = p.respuestas || {};
    const rows = Object.entries(p.miembros || {}).map(([uid, mail]) => {
        const a = answers[uid], valid = a && a.revision === rev, [label, cls] = valid ? BUD_DECISION[a.decision] : ['Sin responder', ''];
        return `<div class="bud-answer"><span>${esc(mail)}</span><span class="bud-state ${cls}">${label}${valid && a.fecha ? ' · ' + esc(fmtDate(a.fecha)) : ''}</span>
          ${valid && a.comentario ? `<p class="insp-help">«${esc(a.comentario)}»</p>` : ''}${a && !valid ? `<p class="insp-help">Respondió la versión ${a.revision}: ${BUD_DECISION[a.decision]?.[0] || ''}.</p>` : ''}</div>`;
    }).join('');
    const missing = Object.entries(p.miembros || {}).filter(([uid]) => answers[uid]?.revision !== rev || answers[uid]?.decision !== 'aceptado').map(([, m]) => m);
    return `<section class="card bud-card bud-portal"><h3>En el portal <small class="muted">versión ${rev}${p.retirado ? ' · retirado' : ''}</small></h3>
      ${bud.doc.estado === 'Aceptado parcialmente' && missing.length ? `<p class="bud-warn">Falta que acepten: ${missing.map(esc).join(', ')}.</p>` : ''}
      <div class="bud-answers">${rows}</div>
      <div class="mig-card-actions"><button class="btn-primary" onclick="budShowAccess().catch(report)">Enlace y accesos · WhatsApp / correo</button>
        <button class="mk-btn" onclick="budFetchAnswers(this).catch(report)">Buscar respuestas</button>
        <button class="mk-btn" onclick="budCopyLink()">Copiar enlace</button>
        ${p.retirado ? '' : '<button class="mk-btn menu-danger" onclick="budUnshare().catch(report)">Retirar del portal</button>'}</div>
      <p class="insp-help">Si cambiás algo y lo reenviás, sube la versión y cada uno vuelve a responder. Las respuestas anteriores quedan en el historial.</p></section>`;
}
const fmtDate = v => { const d = new Date(v); return isNaN(d) ? String(v).slice(0, 10) : d.toLocaleDateString('es-AR', {day: 'numeric', month: 'short', year: 'numeric'}); };
function budShareDialog() {
    const artist = (bud.opts.artistas_det || []).find(a => a.id === bud.doc.artista_id);
    const current = Object.values(bud.doc.portal?.miembros || {});
    const mails = [...new Set([...current, ...(artist?.correos || [])])];
    formDialog(bud.doc.portal?.id ? 'Reenviar presupuesto por el portal' : 'Enviar presupuesto por el portal', `<p class="muted">Cada destinatario entra al portal con su correo y su contraseña, lo ve, lo descarga y responde: <b>acepta</b>, <b>rechaza</b> o <b>pide un ajuste</b>. Si es una banda, mandáselo a cada integrante: el presupuesto queda «Aceptado» cuando aceptan todos.</p>
      ${mails.length ? `<div class="bud-presets">${mails.map(m => `<label class="chk"><input type="checkbox" data-mail="${esc(m)}" ${!current.length || current.includes(m) ? 'checked' : ''}> ${esc(m)}</label>`).join('')}</div>` : `<p class="insp-help">${artist ? 'El artista asociado no tiene correos cargados.' : 'Asociá un artista arriba para ver sus correos, o escribilos acá.'}</p>`}
      <label>Otros correos <small class="muted">separados por coma</small><input id="budExtraMails" placeholder="integrante@correo.com"></label>
      <p class="insp-help">Se publica en tu portal (Firebase). Necesita la conexión con Google activa.</p>`, async () => {
        const form = $('iterationForm');
        const list = [...form.querySelectorAll('[data-mail]:checked')].map(x => x.dataset.mail).concat($('budExtraMails').value.split(/[,;\s]+/).filter(Boolean));
        if (!list.length) throw Error('Elegí o escribí al menos un correo.');
        clearTimeout(bud.timer);
        await api('/api/presupuestos/' + bud.sel, body(bud.doc));
        let status = form.querySelector('.bud-send-status');
        if (!status) { status = document.createElement('p'); status.className = 'insp-help bud-send-status'; form.append(status); }
        const r = await cloudOperation('/api/presupuestos/' + bud.sel + '/compartir', {email: list[0], miembros: list.slice(1)}, status);
        await renderBudgetsPane(bud.sel);
        setTimeout(() => budShowAccess(r.mensaje).catch(report), 0);
    });
    $('iterationSubmit').textContent = 'Enviar';
}
function budInvitation(info, a) {
    return 'Hola' + (a.nombre ? ' ' + a.nombre.split(' ')[0] : '') + '! Te compartí el presupuesto «' + info.titulo + '» en tu portal del estudio:\n' + portalRootUrl(info.url) + '\nUsuario: ' + a.email + '\n'
        + (a.password ? 'Contraseña: ' + a.password : 'Contraseña: la misma que usás en el portal.')
        + '\nEntrá y vas a ver tus presupuestos y tus playlists. Ahí podés ver el presupuesto, descargarlo y aceptarlo, rechazarlo o pedir un ajuste. Siempre es el mismo enlace.';
}
// Accesos del presupuesto: enlace, usuario y contraseña de cada destinatario, con WhatsApp, correo y Gmail.
// Siempre disponibles (las contraseñas quedan cifradas en esta PC), no solo al momento de enviar.
async function budShowAccess(message) {
    const info = await api('/api/presupuestos/' + bud.sel + '/accesos');
    formDialog('Accesos del presupuesto', `${message ? `<p>${esc(message)}</p>` : ''}
      <p class="insp-help">Mandale a cada uno su invitación. WhatsApp y el correo se abren con el mensaje listo: nada se envía hasta que vos lo mandes.</p>
      <p><b>Enlace del portal:</b> <code class="bud-link">${esc(portalRootUrl(info.url))}</code> <small class="muted">(un solo enlace: adentro cada uno ve sus presupuestos y playlists)</small></p>
      ${info.accesos.map((a, i) => `<div class="bud-answer"><span><b>${esc(a.nombre || a.email)}</b>${a.nombre ? `<br><small class="muted">${esc(a.email)}</small>` : ''}<br>
        <small class="muted">${a.password ? 'Contraseña: <code>' + esc(a.password) + '</code>' : 'Contraseña: la que ya usa en el portal (no está guardada en esta PC)'}</small></span>
        ${portalShareButtons(i)}</div>`).join('')}`, async () => {});
    bindPortalShare($('iterationForm'), info.accesos, a => budInvitation(info, a), 'Presupuesto: ' + info.titulo);
    $('iterationSubmit').textContent = 'Listo';
}
async function budFetchAnswers(button) {
    if (button) { button.disabled = true; button.textContent = 'Buscando…'; }
    try {
        const r = await api('/api/presupuestos/' + bud.sel + '/respuestas', body({}));
        notify('Estado: ' + (r.estado || 'sin cambios') + '.');
        await renderBudgetsPane(bud.sel);
    } finally { if (button?.isConnected) { button.disabled = false; button.textContent = 'Buscar respuestas'; } }
}
function budCopyLink() { const url = portalRootUrl(bud.doc.portal.url); navigator.clipboard.writeText(url).then(() => notify('Enlace del portal copiado.')).catch(() => appAlert({title: 'Enlace', message: url})); }
async function budUnshare() {
    if (!await appConfirm({title: 'Retirar del portal', message: '¿Dejar de mostrar este presupuesto en el portal?', detail: 'Las respuestas que ya llegaron quedan registradas.', confirmLabel: 'Retirar'})) return;
    await api('/api/presupuestos/' + bud.sel + '/retirar', body({}));
    await renderBudgetsPane(bud.sel);
}

// ── Seguimiento de pagos (opcional) ──
// Lo que pagó el artista y lo que se pagó a cada músico, con su comprobante. Sale en un informe PDF aparte.
function budPaymentsCard() {
    const d = bud.doc;
    if (!d.seguimiento) return `<section class="card bud-card"><h3>Seguimiento de pagos</h3><p class="muted">Anotá los pagos que recibís y lo que pagás a cada músico, con sus comprobantes.</p>
      <button class="mk-btn" onclick="bud.doc.seguimiento=true;budStructural()">Activar seguimiento de pagos</button></section>`;
    const received = d.pagos_recibidos || [], musicians = d.pagos_musicos || [];
    const sum = rows => rows.reduce((t, r) => t + budConv(Number(r.monto) || 0, r.moneda, d.moneda, d.cotizacion), 0);
    const proof = (kind, i, r) => `<button type="button" class="mk-btn" onclick="budProof('${kind}',${i}).catch(report)" title="${esc(r.comprobante || '')}">${r.comprobante ? '📎 ' + esc(r.comprobante.split(/[\\/]/).pop().slice(0, 24)) : 'Comprobante'}</button>`;
    const cur = (path, v) => `<select data-f="${path}">${['USD', 'ARS'].map(c => `<option ${c === v ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
    const total = bud.calc.total, paid = sum(received), owed = sum(musicians.filter(r => !r.pagado));
    return `<section class="card bud-card bud-pay"><h3>Seguimiento de pagos</h3>
      <h4>Pagos recibidos</h4>${received.map((r, i) => `<div class="bud-pay-row"><input type="date" data-f="pagos_recibidos.${i}.fecha" value="${esc(r.fecha)}">
        <input type="number" min="0" step="0.01" data-f="pagos_recibidos.${i}.monto" value="${r.monto}">${cur(`pagos_recibidos.${i}.moneda`, r.moneda)}
        <input data-f="pagos_recibidos.${i}.medio" value="${esc(r.medio)}" placeholder="Transferencia, efectivo…">${proof('pagos_recibidos', i, r)}
        <button type="button" class="link" onclick="budPayRemove('pagos_recibidos',${i})" aria-label="Quitar">✕</button></div>`).join('') || '<p class="insp-help">Todavía no registraste pagos.</p>'}
      <button class="link" onclick="budPayAdd('pagos_recibidos')">+ Pago recibido</button>
      <h4>Pagos a músicos y técnicos</h4>${musicians.map((r, i) => `<div class="bud-pay-row"><input data-f="pagos_musicos.${i}.nombre" value="${esc(r.nombre)}" placeholder="Nombre">
        <input data-f="pagos_musicos.${i}.concepto" value="${esc(r.concepto)}" placeholder="Concepto" list="budSuggest">
        <input type="number" min="0" step="0.01" data-f="pagos_musicos.${i}.monto" value="${r.monto}">${cur(`pagos_musicos.${i}.moneda`, r.moneda)}
        <label class="check"><input type="checkbox" data-f="pagos_musicos.${i}.pagado" ${r.pagado ? 'checked' : ''}> Pagado</label>${proof('pagos_musicos', i, r)}
        <button type="button" class="link" onclick="budPayRemove('pagos_musicos',${i})" aria-label="Quitar">✕</button></div>`).join('') || '<p class="insp-help">Sin pagos a músicos todavía.</p>'}
      <button class="link" onclick="budPayAdd('pagos_musicos')">+ Pago a músico</button>
      <div class="bud-sum-line"><span>Cobrado</span><b class="mono">${budMoney(paid, d.moneda)} de ${budMoney(total, d.moneda)}</b></div>
      <div class="bud-sum-line"><span>Saldo del artista</span><b class="mono">${budMoney(Math.max(0, total - paid), d.moneda)}</b></div>
      <div class="bud-sum-line"><span>Falta pagar a músicos</span><b class="mono">${budMoney(owed, d.moneda)}</b></div>
      <div class="mig-card-actions"><button class="mk-btn" onclick="budPaymentsPdf().catch(report)">${PDF_ICON}Informe de pagos (PDF)</button></div></section>`;
}
function budPayAdd(kind) {
    const today = new Date().toISOString().slice(0, 10);
    bud.doc[kind] = bud.doc[kind] || [];
    bud.doc[kind].push(kind === 'pagos_recibidos' ? {fecha: today, monto: 0, moneda: bud.doc.moneda_pago || 'USD', medio: '', nota: '', comprobante: ''}
        : {nombre: '', concepto: '', monto: 0, moneda: bud.doc.moneda_pago || 'USD', pagado: false, fecha: '', comprobante: ''});
    budStructural();
}
function budPayRemove(kind, i) {
    const [row] = bud.doc[kind].splice(i, 1);
    budStructural();
    atUndo.push({label: 'Pago quitado', undo: () => { bud.doc[kind].splice(i, 0, row); budStructural(); }, redo: () => { bud.doc[kind].splice(i, 1); budStructural(); }});
}
// El comprobante queda en su ubicación original: se guarda la ruta y aparece en la Mediateca.
async function budProof(kind, i) {
    const row = bud.doc[kind][i];
    let path = '';
    if (window.pywebview?.api?.choose_path) path = await window.pywebview.api.choose_path(false);
    else path = await appPrompt({title: 'Comprobante', message: 'Ruta del archivo del comprobante', value: row.comprobante || ''});
    if (!path) return;
    row.comprobante = path;
    budStructural();
}
async function budPaymentsPdf() {
    clearTimeout(bud.timer);
    await api('/api/presupuestos/' + bud.sel, body(bud.doc));
    const url = '/api/presupuestos/' + bud.sel + '/pagos.pdf';
    if (typeof openPdf === 'function' && window.pywebview?.api?.open_pdf) return openPdf(url, 'Pagos.pdf');
    const a = document.createElement('a'); a.href = url; a.download = ''; document.body.append(a); a.click(); a.remove();
}
