// Actualizaciones automáticas (GitHub Releases) y «Reportar un problema».
// Revisa al abrir la app y cada 6 horas si está activado; avisa con un cartel y actualiza con un clic sin tocar los datos.
const upd = {info: null, job: null, timer: 0};

async function updCheck(manual = false) {
    upd.info = await api('/api/actualizaciones' + (manual ? '?forzar=1' : ''));
    upd.job = upd.info.trabajo || upd.job;
    updBadge();
    if (upd.info.hay_nueva && (manual || updDismissed() !== upd.info.nueva)) updBanner();
    if (manual && !upd.info.hay_nueva) notify(upd.info.sin_conexion ? 'No pude consultar las actualizaciones: revisá la conexión a Internet.' : `Tenés la última versión (${upd.info.actual}).`);
    updRepaintCard();
    return upd.info;
}
function updDismissed() { try { return localStorage.getItem('at.updSkip') || ''; } catch { return ''; } }
function updBadge() {
    const button = $('sideConfig'); if (!button) return;
    let dot = button.querySelector('.side-count');
    if (upd.info?.hay_nueva) {
        if (!dot) { dot = document.createElement('b'); dot.className = 'side-count'; dot.title = 'Hay una versión nueva'; button.appendChild(dot); }
        dot.textContent = '1';
    } else dot?.remove();
}
function updBanner() {
    let box = $('updBanner');
    if (!box) { box = document.createElement('div'); box.id = 'updBanner'; box.className = 'upd-banner'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const i = upd.info, job = upd.job;
    box.innerHTML = `<div><b>AudioTaller ${esc(i.nueva)} está disponible</b><small class="muted">Tenés la ${esc(i.actual)}. Se actualiza sin tocar tu biblioteca ni tus proyectos.</small>
        ${job?.estado === 'descargando' ? `<div class="upd-bar"><i style="width:${job.progreso || 0}%"></i></div><small class="muted">${esc(job.mensaje)} ${job.progreso || 0} %</small>` : ''}
        ${job?.estado === 'error' ? `<small class="warn-amber">${esc(job.mensaje)}</small>` : ''}</div>
      <div class="row-tight">${i.pagina ? `<a class="btn-link" href="${esc(i.pagina)}" target="_blank" rel="noopener noreferrer">Novedades ↗</a>` : ''}
        ${job?.estado === 'listo' ? `<button class="btn-primary" onclick="updInstall().catch(report)">Instalar y reiniciar</button>`
          : `<button class="btn-primary" ${job?.estado === 'descargando' ? 'disabled' : ''} onclick="updDownload().catch(report)">${job?.estado === 'descargando' ? 'Descargando…' : 'Actualizar ahora'}</button>`}
        <button class="alt" onclick="updLater()">Más tarde</button></div>`;
}
function updLater() {
    try { localStorage.setItem('at.updSkip', upd.info?.nueva || ''); } catch {}
    $('updBanner')?.remove();
}
async function updDownload() {
    upd.job = await api('/api/actualizaciones/descargar', body({}));
    updBanner(); updRepaintCard();
    clearInterval(upd.timer);
    upd.timer = setInterval(async () => {
        upd.job = await api('/api/actualizaciones/estado').catch(() => upd.job);
        if (upd.job.estado !== 'descargando') clearInterval(upd.timer);
        if ($('updBanner')) updBanner();
        updRepaintCard();
    }, 700);
}
async function updInstall() {
    const result = await api('/api/actualizaciones/instalar', body({}));
    notify(result.mensaje);
    if ($('updBanner')) $('updBanner').innerHTML = `<div><b>${esc(result.mensaje)}</b></div>`;
}
async function updSetAuto(on) {
    await api('/api/actualizaciones/preferencias', body({auto: on}));
    if (upd.info) upd.info.auto = on;
    notify(on ? 'AudioTaller va a buscar actualizaciones solo.' : 'Listo: buscás las actualizaciones vos desde acá.');
}

// ── Configuración: tarjeta de versión, actualizaciones y reporte de problemas ──
function updatesCardHtml() {
    const i = upd.info || {}, job = upd.job;
    return `<section class="card upd-card" id="updCard" aria-labelledby="updTitle">
      <div><div class="eyebrow">AudioTaller ${esc(i.actual || '')} ${esc(i.canal || '')}</div><h2 id="updTitle">Actualizaciones y ayuda</h2>
        <p class="muted">${i.hay_nueva ? `Hay una versión nueva: <b>${esc(i.nueva)}</b>.` : i.sin_conexion ? 'No pude consultar si hay versiones nuevas (sin conexión).' : 'Tenés la última versión publicada.'}
          Al actualizar se reemplaza solo el programa: tu biblioteca, tus proyectos y la configuración quedan como están.</p>
        ${job?.estado === 'descargando' ? `<div class="upd-bar"><i style="width:${job.progreso || 0}%"></i></div>` : ''}${job?.estado === 'error' ? `<p class="warn-amber">${esc(job.mensaje)}</p>` : ''}</div>
      <div class="mig-card-actions">
        ${i.hay_nueva ? (job?.estado === 'listo' ? '<button class="btn-primary" onclick="updInstall().catch(report)">Instalar y reiniciar</button>'
          : `<button class="btn-primary" ${job?.estado === 'descargando' ? 'disabled' : ''} onclick="updDownload().catch(report)">${job?.estado === 'descargando' ? `Descargando ${job.progreso || 0} %` : 'Actualizar ahora'}</button>`) : ''}
        <button class="mk-btn" onclick="updCheck(true).catch(report)">Buscar actualizaciones</button>
        <label class="chk"><input type="checkbox" ${i.auto === false ? '' : 'checked'} onchange="updSetAuto(this.checked).catch(report)"> Buscar solo y avisarme</label>
        <button class="mk-btn" onclick="openManual().catch(report)">Manual de uso</button>
        <button class="mk-btn" onclick="reportProblem().catch(report)">Reportar un problema</button></div>
      ${typeof versionHistoryHtml === 'function' ? versionHistoryHtml() : ''}
      <p class="muted upd-credits">Desarrollado por Bravo, Nahuel · Paganini, Silvio · Ramírez, Pedro A. · Rearte, Hernán · Velasco, Zharelly. Contacto de desarrollo: pedroagustinramirezz@gmail.com · noahbprod.contacto@gmail.com</p></section>`;
}
function updRepaintCard() {
    const card = $('updCard'); if (!card) return;
    const fresh = document.createElement('div'); fresh.innerHTML = updatesCardHtml();
    card.replaceWith(fresh.firstElementChild);
}
async function reportProblem() {
    // Se abre el correo del usuario con los datos técnicos; no se envía nada solo ni se adjuntan datos de la biblioteca.
    const d = await api('/api/reportar-problema');
    const subject = `AudioTaller ${d.version} · problema`;
    const text = ['Contanos qué pasó (qué estabas haciendo, qué esperabas y qué pasó):', '', '', 'Si podés, adjuntá una captura de pantalla.', '',
        '— Datos técnicos —', `Versión: ${d.version}`, `Sistema: ${d.sistema}`, `Pantalla: ${document.body.dataset.page || ''}`].join('\n');
    const link = document.createElement('a');
    link.href = `mailto:${d.correo}?${d.copia ? 'cc=' + encodeURIComponent(d.copia) + '&' : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    document.body.appendChild(link); link.click(); link.remove();
    notify(`Se abrió tu correo para escribir a ${d.correo}. Si no se abrió, escribí a esa dirección.`);
}

// Primera revisión unos segundos después de abrir (sin trabar el arranque) y luego cada 6 horas.
setTimeout(() => api('/api/actualizaciones').then(info => { upd.info = info; if (info.auto !== false) return updCheck(false); }).catch(() => {}), 12000);
setInterval(() => { if (upd.info?.auto !== false) updCheck(false).catch(() => {}); }, 6 * 3600 * 1000);

// Manual de uso (PDF navegable incluido en la app).
async function openManual() { return openPdf('/static/docs/Manual-AudioTaller.pdf', 'Manual-AudioTaller.pdf'); }
