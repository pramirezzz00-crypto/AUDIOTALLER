// Portal del artista · cara del productor: quién tiene acceso, con qué usuario y contraseña, qué ve cada uno
// (playlists y presupuestos) y el registro de todo lo que se compartió. La cara del artista es la portada del portal:
// entra con su correo y contraseña y ve sus playlists y presupuestos juntos.
const portalPane = {data: null, root: '', q: '', show: {}};

async function renderPortalPane() {
    const root = $('portalPane');
    root.innerHTML = '<div class="pp-wrap"><p class="muted">Cargando el portal…</p></div>';
    const [state, data] = await Promise.all([api('/api/portal/config'), api('/api/portal/accesos')]);
    portalPane.data = data;
    portalPane.root = state.portal?.url || '';
    paintPortalPane();
}
function portalPaneInvite(a) {
    const root = portalPane.root;
    return 'Hola' + (a.nombre ? ' ' + a.nombre.split(' ')[0] : '') + '! Este es tu portal del estudio, donde ves tus playlists para escuchar y comentar y tus presupuestos:\n'
        + root + '\nUsuario: ' + a.email + '\n' + (a.password ? 'Contraseña: ' + a.password : 'Contraseña: la que ya usás en el portal.');
}
function paintPortalPane() {
    const d = portalPane.data, q = portalPane.q.toLowerCase();
    const people = d.personas.filter(p => !q || [p.email, p.nombre, ...p.playlists.map(x => x.titulo), ...p.presupuestos.map(x => x.titulo)].join(' ').toLowerCase().includes(q));
    const stateTag = (text, cls) => `<span class="bud-state ${cls}">${esc(text)}</span>`;
    const card = (p, i) => {
        const shown = portalPane.show[p.email];
        return `<article class="card pp-person"><div class="pp-person-head"><div><strong>${esc(p.nombre || p.email)}</strong>${p.nombre ? `<small class="muted">${esc(p.email)}</small>` : ''}</div>
            <span class="muted">${p.activos ? countLabel(p.activos, 'elemento activo', 'elementos activos') : 'Sin nada activo'}</span></div>
          <div class="pp-cred"><span>Usuario <code>${esc(p.email)}</code></span>
            <span>Contraseña ${p.password ? `<code>${shown ? esc(p.password) : '••••••••'}</code> <button class="link" onclick="portalPane.show['${esc(p.email)}']=${!shown};paintPortalPane()">${shown ? 'Ocultar' : 'Ver'}</button>` : '<span class="muted">no está guardada en esta PC</span>'}
              · <button class="link" onclick="portalNewPassword('${esc(p.email)}').catch(report)" title="Si la olvidó o no la tenés: se crea una nueva y queda guardada acá">Contraseña nueva</button></span></div>
          <div class="pp-lists"><div><span class="eyebrow">Playlists</span>${p.playlists.map(x => `<div class="pp-item"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.titulo)}</a>
              ${stateTag(x.archivada ? 'En historial' : x.estado, x.estado === 'Publicado' && !x.archivada ? 'ok' : '')}</div>`).join('') || '<p class="insp-help">Ninguna.</p>'}</div>
            <div><span class="eyebrow">Presupuestos</span>${p.presupuestos.map(x => `<div class="pp-item"><button class="link" onclick="bud.sel='${x.id}';go('budgetsPane')">${esc(x.titulo)}${x.numero ? ' · N.° ' + esc(x.numero) : ''}</button>
              ${stateTag(x.retirado ? 'Retirado' : x.respuesta ? {aceptado: 'Aceptó', rechazado: 'Rechazó', ajuste: 'Pidió ajuste'}[x.respuesta] : 'Sin responder', x.respuesta === 'aceptado' ? 'ok' : x.respuesta === 'rechazado' ? 'bad' : x.retirado ? '' : 'sent')}</div>`).join('') || '<p class="insp-help">Ninguno.</p>'}</div></div>
          <div class="pp-foot"><span class="insp-help">Invitación a su portada (todo junto, con un solo usuario):</span>${portalShareButtons(i)}</div></article>`;
    };
    $('portalPane').innerHTML = `<div class="pp-wrap"><div class="pp-head"><div><h1>Portal del artista</h1>
        <p class="muted">Lo que compartiste con cada persona y sus accesos. Cada artista entra a ${portalPane.root ? `<a href="${esc(portalPane.root)}" target="_blank" rel="noopener noreferrer">${esc(portalPane.root.replace('https://', ''))}</a>` : 'la portada de tu portal'} con su correo y contraseña y ve sus playlists y presupuestos.</p></div>
        <div class="row"><button class="mk-btn" onclick="portalSyncNow(this).catch(report)">Revisar respuestas del portal</button><button class="mk-btn" onclick="portalGuideDialog()">Instructivo</button><button class="mk-btn" onclick="portalSetupDialog().catch(report)">Configurar portal</button></div></div>
      <div class="mig-tabs" role="tablist"><button class="${portalPane.tab !== 'registro' ? 'is-on' : ''}" onclick="portalPane.tab='personas';paintPortalPane()">Accesos (${d.personas.length})</button>
        <button class="${portalPane.tab === 'registro' ? 'is-on' : ''}" onclick="portalPane.tab='registro';paintPortalPane()">Registro (${d.registro.length})</button></div>
      <input class="pp-search" placeholder="Buscar por persona, playlist o presupuesto" value="${esc(portalPane.q)}" oninput="portalPane.q=this.value;clearTimeout(portalPane.t);portalPane.t=setTimeout(()=>{paintPortalPane();const s=document.querySelector('.pp-search');s.focus();s.setSelectionRange(s.value.length,s.value.length)},250)">
      ${portalPane.tab === 'registro' ? portalLogHtml(q) : `<div class="pp-people" data-view="portal">${people.map(card).join('') || '<p class="muted">Todavía no compartiste nada por el portal. Publicá una playlist o enviá un presupuesto y van a aparecer acá.</p>'}</div>`}</div>`;
    if (portalPane.tab !== 'registro') bindPortalShare($('portalPane'), people, portalPaneInvite, 'Tu portal del estudio');
}
function portalLogHtml(q) {
    const rows = portalPane.data.registro.filter(r => !q || [r.titulo, r.accion, ...(r.personas || [])].join(' ').toLowerCase().includes(q));
    return `<div class="card pp-log"><table><thead><tr><th>Fecha</th><th>Qué</th><th>Acción</th><th>Con quién</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="mono">${esc(new Date(r.fecha).toLocaleString('es-AR', {dateStyle: 'short', timeStyle: 'short'}))}</td><td><b>${esc(r.tipo === 'presupuesto' ? 'Presupuesto' : 'Playlist')}</b> · ${esc(r.titulo)}</td>
        <td>${esc(r.accion)}${r.detalle && !/^https?:/.test(r.detalle) ? `<br><small class="muted">«${esc(r.detalle)}»</small>` : ''}</td><td>${(r.personas || []).map(esc).join(', ')}</td></tr>`).join('')
        || '<tr><td colspan="4" class="muted">Sin movimientos todavía. Desde esta versión queda registrado cada envío, actualización, respuesta y retiro.</td></tr>'}</tbody></table></div>`;
}

// Contraseña nueva para un acceso (el artista la olvidó y no le llegó el correo de recuperación, o no la tenés guardada).
async function portalNewPassword(email) {
    if (!await appConfirm({title: 'Contraseña nueva', message: `¿Crear una contraseña nueva para ${email}?`, detail: 'La anterior deja de funcionar. La nueva queda guardada acá para mandársela por WhatsApp o correo.', confirmLabel: 'Crear contraseña nueva', danger: false})) return;
    const r = await api('/api/portal/accesos/clave', body({email}));
    portalPane.show[email] = true;
    await renderPortalPane();
    notify(`Contraseña nueva para ${email}: ${r.password}. Mandásela con los botones de abajo.`);
}
