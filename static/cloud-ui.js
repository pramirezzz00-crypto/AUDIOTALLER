// Configuración inicial del proyecto propio. El estado público nunca incluye
// tokens de Google. Publicar requiere confirmar los archivos compartidos.
let lastCloudResult=null;
const cloudDelay=()=>new Promise(resolve=>setTimeout(resolve,1000));
async function cloudOperation(url,data,status){
    const task=await api(url,body(data));
    while(true){
        const result=await api('/api/portal/tareas/'+task.id);
        if(status?.isConnected)status.textContent=result.mensaje || 'Procesando…';
        if(result.estado==='error')throw Error(result.mensaje);
        if(result.estado==='completado'){lastCloudResult=result.resultado;return result.resultado;}
        await cloudDelay();
    }
}
const PORTAL_GUIDE_URL='/static/docs/Instructivo-Portal-del-artista-AudioTaller.pdf';
async function downloadPortalGuide(){
    if(window.pywebview?.api?.open_pdf)return openPdf(PORTAL_GUIDE_URL,'Instructivo-Portal-del-artista-AudioTaller.pdf');
    const link=document.createElement('a');link.href=PORTAL_GUIDE_URL;link.download='Instructivo-Portal-del-artista-AudioTaller.pdf';document.body.append(link);link.click();link.remove();
}
// Dos prompts: «guía» acompaña al productor paso a paso; «automático» es para una IA en modo agente que lo hace sola.
async function copyPortalAiPrompt(button,kind='guia'){
    const text=await (await fetch(kind==='auto'?'/static/docs/prompt-ia-automatica-portal.txt':'/static/docs/prompt-asistencia-ia-portal.txt')).text();
    if(window.pywebview?.api?.copy_text&&await window.pywebview.api.copy_text(text)){if(button)button.textContent='Prompt copiado';return notify('Prompt copiado: pegalo en tu IA');}
    try{await navigator.clipboard.writeText(text);if(button)button.textContent='Prompt copiado';notify('Prompt copiado: pegalo en tu IA');}
    catch{const box=document.createElement('textarea');box.readOnly=true;box.value=text;(button||document.body).after(box);box.select();}
}
function portalGuideDialog(){
    formDialog('Instructivo · Gestionar tu Portal del artista',`<p>Guía paso a paso para crear, conectar y mantener la página web donde tus artistas escuchan las mezclas y te dejan devoluciones. Está pensada para hacerla sin saber programar, aunque sea la primera vez que usás Google Drive, Firebase o una API.</p>
      <ul><li>Preparar Firebase y Google Cloud gratis (plan Spark).</li><li>Conectar AudioTaller e instalar el portal.</li><li>Publicar playlists y compartirlas por WhatsApp.</li><li>Responder devoluciones y enviar la corrección con antes/después.</li><li>Problemas frecuentes y qué hacer con cada mensaje.</li></ul>
      <div class="row"><button type="button" id="portalGuideSave">Abrir instructivo (PDF)</button></div>
      <h3>¿Preferís que te ayude una IA?</h3>
      <div class="row"><button type="button" class="alt" id="portalGuidePrompt">Copiar prompt de guía paso a paso</button><button type="button" class="alt" id="portalAutoPrompt">Copiar prompt para IA automática</button></div>
      <ul class="muted"><li><b>Guía paso a paso:</b> pegalo en un chat de Claude, ChatGPT, Gemini u otra IA. Te dice qué tocar en cada pantalla, vos lo hacés y te ayuda con los errores.</li>
        <li><b>IA automática:</b> para una IA en modo agente que puede usar tu navegador y AudioTaller (por ejemplo Claude con uso de la computadora). Hace toda la configuración y te pide a vos solo el inicio de sesión y los permisos de Google, hasta que AudioTaller muestre en verde «El portal está instalado y al día».</li></ul>
      <p class="muted">El instructivo viene incluido en AudioTaller; no necesita internet para abrirlo.</p>`,async()=>{},()=>{
        $('iterationSubmit').textContent='Cerrar';
        $('portalGuideSave').onclick=()=>downloadPortalGuide().catch(report);
        $('portalGuidePrompt').onclick=event=>copyPortalAiPrompt(event.currentTarget).catch(report);
        $('portalAutoPrompt').onclick=event=>copyPortalAiPrompt(event.currentTarget,'auto').catch(report);
    });
}
async function portalSetupDialog(){
    const state=await api('/api/portal/config'),config=state.config;
    const [statusText,statusClass]=portalStatusText(state),url=state.portal?.url;
    formDialog('Portal del artista',`<p>La página web donde tus artistas escuchan las mezclas y te dejan devoluciones. Se arma en tu propio proyecto gratuito de Firebase (plan Spark), siguiendo el <button type="button" class="link" onclick="portalGuideDialog()">instructivo paso a paso</button>.</p>
      <p role="status" class="${statusClass}">${esc(statusText)}${url?` Dirección de tu portal: <b>${esc(url)}</b>`:''}</p>
      <label id="cloudProfileDrop" class="drop-zone">¿Te pasaron un perfil de conexión de AudioTaller? Importalo acá<input type="file" accept="application/json,.json"><span role="status"></span></label>
      <h3>1. Datos de tu proyecto de Firebase</h3>
      <label>ID del proyecto<input name="projectId" value="${esc(config.projectId)}" placeholder="audiotaller-ejemplo" required></label>
      <label>Clave web pública de Firebase (apiKey)<input name="apiKey" value="${esc(config.apiKey)}" required autocomplete="off"></label>
      <label>Nombre del sitio (vacío = uno único para tu proyecto)<input name="siteId" value="${esc(config.siteId)}" placeholder="Se genera solo al guardar"></label>
      <p class="muted">Cada productor usa <b>su propio</b> proyecto de Firebase: no compartas el proyecto ni sus claves con otros productores.</p>
      <h3>2. Cómo te ven tus artistas</h3>
      <label>Nombre de tu estudio o productor<input name="producerName" value="${esc(config.producerName)}" maxlength="150" placeholder="Estudio Norte"></label>
      <label>Correo de contacto para tus artistas<input name="contactEmail" type="email" value="${esc(config.contactEmail || '')}" maxlength="250" placeholder="contacto@tuestudio.com"></label>
      <p class="muted">Aparecen en la página principal del portal y en su política de privacidad, que Google pide para publicar tu app. Usá un correo que revises.</p>
      <label>Color del portal<input type="color" name="color" value="${esc(config.color || '#55d6be')}"></label>
      <p>Tocá <b>Guardar configuración</b> (abajo) y volvé a abrir esta ventana: vas a ver la dirección exacta de tu portal.</p>
      <h3>3. Cliente de Google y autorización</h3>
      <label id="cloudClientDrop" class="drop-zone">Arrastrá o elegí el JSON del cliente OAuth de escritorio<input type="file" accept="application/json,.json"><span role="status"></span></label>
      <p id="cloudGoogleState" role="status">${esc(state.google.estado)} · ${state.google.cliente?'Cliente importado':'Falta el cliente OAuth'}</p>
      <div class="row"><button type="button" class="alt" id="cloudConnect">Autorizar Google</button><button type="button" class="alt" id="cloudDisconnect">Desconectar en esta PC</button></div>
      <label class="chk"><input type="checkbox" name="oauthProduccion" ${config.oauthProduccion?'checked':''}> Mi app de Google ya está publicada («En producción», Paso 8 del instructivo). Si la dejaste «En prueba», Google vence esta autorización a los 7 días y hay que volver a tocar Autorizar Google.</label>
      <p class="muted">Google pide dos permisos: los archivos de Drive que crea AudioTaller y la administración de tu proyecto de Google Cloud (para instalar el portal). Las credenciales se protegen con tu cuenta de Windows o el Llavero de macOS. Desconectar no borra publicaciones.</p>
      <h3>4. Instalar o actualizar el portal</h3><label><input type="checkbox" id="cloudDedicated" ${state.portal?.instalado?'checked':''}> Confirmo que este proyecto es exclusivo de AudioTaller. La instalación configura las reglas de Firestore y la web del sitio indicado.</label>
      <button type="button" id="cloudInstall">Instalar / actualizar portal en Firebase</button><p id="cloudInstallState" role="status"></p>
      <p class="muted">Usalo también después de actualizar AudioTaller o de cambiar tu nombre o tu correo de contacto: no hace falta publicar una playlist. No activa Blaze, Cloud Storage ni facturación.</p>
      <h3>5. Clave de reproducción</h3>
      <label>Clave pública para reproducción desde Drive<input name="driveApiKey" value="${esc(config.driveApiKey)}" placeholder="Vacío = usar la clave web de Firebase" autocomplete="off"></label>
      <p class="muted">Creala en Google Cloud restringida a <b>Google Drive API</b> y a la dirección de tu portal${url?` (<b>${esc(url)}/*</b>)`:''}. No es una contraseña ni una clave privada.</p>`,async data=>{
        await api('/api/portal/config',body(data));
    },form=>{
        $('iterationSubmit').textContent='Guardar configuración';
        const status=$('cloudGoogleState');
        bindDropZone($('cloudProfileDrop'),async files=>{
            try{if(files.length!==1)throw Error('Elegí un solo perfil de conexión.');const data=new FormData();data.append('file',files[0]);
                const response=await fetch('/api/portal/conexion/importar',{method:'POST',body:data});const result=await response.json();if(!response.ok)throw Error(result.error || 'No se pudo importar.');
                dialogDirty=false;closeIterationDialog();await portalSetupDialog();
            }catch(error){$('iterationError').textContent=error.message;}
        });
        const refresh=async()=>{const next=await api('/api/portal/config');if(status.isConnected){status.textContent=next.google.estado+(next.google.conectado?' · Conectado':'');return next;}return null;};
        bindDropZone($('cloudClientDrop'),async files=>{
            try{
                if(files.length!==1)throw Error('Elegí un solo JSON OAuth.');
                const data=new FormData();data.append('file',files[0]);
                const response=await fetch('/api/portal/google/cliente',{method:'POST',body:data});
                if(!response.ok)throw Error((await response.json()).error || 'No se pudo importar.');
                if(status.isConnected){$('cloudClientDrop').querySelector('[role=status]').textContent='Cliente importado. Su contenido no se muestra ni se publica.';await refresh();}
            }catch(error){if(status.isConnected)$('iterationError').textContent=error.message;}
        });
        $('cloudConnect').onclick=async()=>{
            try{
                await api('/api/portal/google/conectar',body({}));
                while(status.isConnected){const next=await refresh();if(!next?.google.esperando)break;await cloudDelay();}
            }catch(error){if(status.isConnected)$('iterationError').textContent=error.message;}
        };
        $('cloudDisconnect').onclick=async()=>{try{await api('/api/portal/google/desconectar',body({}));await refresh();}catch(error){$('iterationError').textContent=error.message;}};
        $('cloudInstall').onclick=async()=>{
            if(!$('cloudDedicated').checked){$('iterationError').textContent='Confirmá que el proyecto es exclusivo de AudioTaller.';return;}
            const button=$('cloudInstall'),progress=$('cloudInstallState');button.disabled=true;
            try{
                await api('/api/portal/config',body(Object.fromEntries(new FormData(form))));
                const result=await cloudOperation('/api/portal/instalar',{proyecto_dedicado:true},progress);
                if(progress.isConnected)progress.textContent=result.mensaje+' '+result.url;
            }catch(error){if(progress.isConnected)$('iterationError').textContent=error.message;}finally{button.disabled=false;}
        };
    });
}
async function publishWebDialog(){
    const playlist=playlistCurrent;
    const [state,publications,recipients]=await Promise.all([api('/api/portal/config'),api('/api/playlists/'+playlist.id+'/publicaciones-web'),api('/api/portal/destinatarios')]);
    if(!state.config.projectId || !state.google.conectado){await portalSetupDialog();return;}
    const existing=publications.find(publication=>publication.proyecto===state.config.projectId);
    formDialog('Publicar playlist en la web',`<p>${esc(playlist.nombre)} · ${playlist.audios.length} audios. Se subirán copias a Drive, conservando los originales.</p>
      ${existing?`<p>La publicación se actualizará conservando su dirección:</p><a href="${esc(existing.url)}" target="_blank" rel="noopener noreferrer">${esc(existing.url)}</a>`:'<p>Se creará un enlace nuevo para esta playlist.</p>'}
      <label>Artista de tu agenda<select id="webRecipient"><option value="">Elegir artista o ingresar otro correo</option>${recipients.map(person=>`<option value="${esc(person.id)}">${esc(person.nombre)}${person.correos.length?'':' · sin correo registrado'}</option>`).join('')}</select></label>
      <label>Correo del artista<input name="email" type="email" value="${esc(existing?.email)}" required></label>
      <div id="webMembers"></div>
      <label>Contraseña del artista<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="Primera publicación: elegir una contraseña"></label>
      <button type="button" id="generateArtistPassword" class="alt">Generar contraseña segura</button><p class="muted">La cuenta se crea al publicar. Al actualizar dejá la contraseña vacía para conservarla. Si el correo ya tiene cuenta, usá su contraseña actual. La invitación se guarda cifrada en esta PC para volver a copiarla.</p>
      <label>Vigencia en días<input name="dias" type="number" min="1" max="365" value="7" required></label>
      <label class="chk"><input type="checkbox" name="sin_vencimiento" id="webNoExpiry"> Sin vencimiento: el enlace queda disponible hasta que lo revoques o quites la playlist</label>
      <p class="muted">Con la app de Google «En producción» podés publicar sin vencimiento. Si preferís que caduque, elegí los días.</p>
      <label><input name="audios_publicos" type="checkbox" required> Compartir los audios por enlace en Drive. Entiendo que quien obtenga ese enlace directo podrá escucharlos, aunque la playlist venza.</label>
      <p id="webPublishProgress" role="status"></p><p class="muted">Mantené AudioTaller abierto hasta terminar. No se envían correos automáticamente.</p>
      ${existing?'<button type="button" class="alt" id="webRevoke">Revocar la página publicada</button><p class="muted">Revocar la página no retira los enlaces directos de Drive.</p>':''}`,async data=>{
        data.audios_publicos=$('iterationForm').elements.audios_publicos.checked;
        if($('iterationForm').elements.sin_vencimiento.checked)data.dias=0;
        delete data.sin_vencimiento;
        data.descarga=false;
        data.miembros=[...$('iterationForm').querySelectorAll('[data-member]:checked')].map(box=>box.value);
        delete data.miembro;
        const result=await cloudOperation('/api/playlists/'+playlist.id+'/publicar-web',data,$('webPublishProgress'));
        $('iterationDialog').addEventListener('close',()=>cloudResultDialog(result),{once:true});
    },form=>{
        $('iterationSubmit').textContent='Publicar / actualizar';
        {const days=form.elements.dias,none=$('webNoExpiry');const sync=()=>{days.disabled=none.checked;days.required=!none.checked;};none.onchange=sync;
         api('/api/playlists/'+playlist.id+'/opciones').then(o=>{if(o.vence==='0'&&existing)none.checked=true;else if(Number(o.vence)>0)days.value=o.vence;sync();}).catch(()=>{});}
        const email=form.elements.email;
        // Bandas: además del correo principal, cada integrante con mail recibe su propio acceso al mismo portal.
        const paintMembers=person=>{
            const others=(person?.integrantes || []).filter(member=>member.email!==email.value.trim().toLowerCase());
            $('webMembers').innerHTML=others.length?`<fieldset class="web-members"><legend>Dar acceso también a los integrantes</legend>
              ${others.map(member=>`<label class="chk"><input type="checkbox" name="miembro" data-member value="${esc(member.email)}" checked> ${esc(member.nombre || member.email)} <small class="muted">${esc(member.email)}</small></label>`).join('')}
              <p class="muted">Cada integrante entra con su correo y una contraseña generada; las invitaciones quedan listas para WhatsApp al publicar.</p></fieldset>`:'';
        };
        for(const person of recipients){
            for(const member of person.integrantes || [])portalPeople[member.email]=member;
            if(person.correos[0] && person.whatsapp)portalPeople[person.correos[0]]={nombre:person.nombre,...portalPeople[person.correos[0]],telefono:person.whatsapp};
        }
        $('webRecipient').onchange=()=>{const person=recipients.find(person=>person.id===$('webRecipient').value);if(person)email.value=person.correos[0] || '';paintMembers(person);};
        email.addEventListener('change',()=>paintMembers(recipients.find(person=>person.id===$('webRecipient').value)));
        {const person=recipients.find(person=>person.id===playlist.audios[0]?.artista_id);if(person){$('webRecipient').value=person.id;if(!existing)email.value=person.correos[0] || '';paintMembers(person);}}
        $('generateArtistPassword').onclick=()=>{
            if(existing?.email===email.value.trim().toLowerCase()){$('iterationError').textContent='Este artista ya tiene acceso. Dejá la contraseña vacía para conservarla; este formulario no cambia contraseñas.';return;}
            const bytes=crypto.getRandomValues(new Uint8Array(18));form.elements.password.value=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');};
        if(existing){const access=document.createElement('button');access.type='button';access.className='alt';access.textContent='Copiar datos de acceso';access.onclick=async()=>{try{const value=await api('/api/portal/publicaciones/'+existing.id+'/acceso');await copyPortalInvitation(value,access);
            if(value.miembros?.length && !$('webMemberInvites')){const box=document.createElement('div');box.id='webMemberInvites';box.innerHTML=memberInvitesHtml(value);access.after(box);bindMemberInvites(value);}}catch(error){$('iterationError').textContent=error.message;}};$('webRevoke').before(access);}
        if(existing)$('webRevoke').onclick=async()=>{
            try{const result=await api('/api/portal/publicaciones/'+existing.id+'/revocar',body({}));$('webPublishProgress').textContent=result.mensaje;}
            catch(error){$('iterationError').textContent=error.message;}
        };
    });
}
function cloudResultDialog(result){
    formDialog('Playlist publicada',`<p>${esc(result.mensaje)}</p><label>Enlace del artista<input readonly value="${esc(result.url)}" id="cloudPublishedUrl"></label>
      <p>Usuario: <b>${esc(result.email)}</b></p>${result.password?`<label>Contraseña elegida (guardala ahora)<input readonly value="${esc(result.password)}"></label>`:'<p>Se conserva la contraseña del acceso existente.</p>'}
      <a href="${esc(result.url)}" target="_blank" rel="noopener noreferrer">Abrir el portal</a><button type="button" id="copyPublishedUrl" class="alt">Copiar enlace</button><button type="button" id="copyPortalInvitation" class="alt">Copiar invitación para WhatsApp</button>
      ${String(portalPeople[result.email]?.telefono || '').replace(/\D/g,'')?`<a class="mk-btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(String(portalPeople[result.email].telefono).replace(/\D/g,''))}?text=${encodeURIComponent(portalInvitation(result))}">Abrir WhatsApp de ${esc(portalPeople[result.email].nombre || result.email)}</a>`:''}
      ${memberInvitesHtml(result)}
      <p class="muted">Los enlaces directos de audio son públicos. No se enviaron mensajes al artista.</p>`,async()=>{});
    $('iterationSubmit').textContent='Listo';
    bindMemberInvites(result);
    $('copyPublishedUrl').onclick=async()=>{try{await navigator.clipboard.writeText(result.url);$('copyPublishedUrl').textContent='Copiado';}catch{$('cloudPublishedUrl').focus();$('cloudPublishedUrl').select();}};
    $('copyPortalInvitation').onclick=()=>copyPortalInvitation(result,$('copyPortalInvitation')).catch(report);
}

const portalRootUrl = url => String(url || '').replace(/\/[pbf]\/[a-f0-9]{32}\/?$/, '');
function portalInvitation(value){return 'Te compartí una playlist para escuchar en tu portal del estudio:\n'+portalRootUrl(value.url)+'\nUsuario: '+value.email+'\n'+(value.password?'Contraseña: '+value.password:'Contraseña: la que ya usás en el portal.')+'\nEntrá y vas a ver tus playlists y tus presupuestos. Podés escuchar y dejar tus devoluciones en el minuto exacto de cada audio. Siempre es el mismo enlace.';}
// Integrantes de la banda: una invitación por persona (su correo y su contraseña), para copiar o abrir en WhatsApp.
const portalPeople={};
function memberInvitesHtml(result){
    const members=result.miembros || [];
    if(!members.length)return '';
    return `<fieldset class="web-members"><legend>Accesos de los integrantes</legend>${members.map((member,index)=>{
        const person=portalPeople[member.email] || {},phone=String(person.telefono || '').replace(/\D/g,'');
        return `<div class="web-member-row"><span><b>${esc(person.nombre || member.email)}</b> <small class="muted">${esc(member.email)}</small></span>
          <button type="button" class="alt" data-member-copy="${index}">Copiar invitación</button>
          ${phone?`<a class="mk-btn" data-member-wa="${index}" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(phone)}?text=${encodeURIComponent(portalInvitation({...result,...member}))}">WhatsApp</a>`:''}</div>`;}).join('')}
      ${(result.omitidos || []).length?`<p class="warn-amber">Sin acceso nuevo (ya tienen una cuenta con otra contraseña): ${esc(result.omitidos.join(', '))}. Pediles que entren con su contraseña de siempre o publicá con su correo como principal.</p>`:''}</fieldset>`;
}
function bindMemberInvites(result){
    document.querySelectorAll('[data-member-copy]').forEach(button=>button.onclick=()=>copyPortalInvitation({...result,...result.miembros[Number(button.dataset.memberCopy)]},button).catch(report));
}
async function copyPortalInvitation(value,button){
    const message=portalInvitation(value);
    try{await navigator.clipboard.writeText(message);button.textContent='Invitación copiada';}
    catch{const box=document.createElement('textarea');box.readOnly=true;box.value=message;button.after(box);box.focus();box.select();button.textContent='Seleccioná y copiá la invitación';}
}
async function feedbackDialog(scope={}){
    const query=new URLSearchParams(scope),notes=await api('/api/portal/devoluciones?'+query);
    const saveNote=async(i,form)=>{const estado=form.querySelector(`[data-feedback-state="${i}"]`).value,nota_interna=form.querySelector(`[data-feedback-note="${i}"]`).value;
        await api('/api/portal/devoluciones/'+encodeURIComponent(notes[i].id),body({estado,nota_interna}));notes[i].estado=estado;notes[i].nota_interna=nota_interna;};
    formDialog('Devoluciones del artista',`<p>Las devoluciones conservan la entrega y versión escuchadas. Tus estados y notas internas no se muestran al artista.</p>
      <button type="button" id="feedbackSync">Buscar nuevas devoluciones</button><p id="feedbackSyncStatus" role="status"></p>
      <div id="feedbackList">${notes.length?'':'<p>Todavía no hay devoluciones descargadas. Pulsá Buscar nuevas devoluciones para consultar el portal.</p>'}
      ${notes.map((note,index)=>`<article class="panel"><h3>${esc(note.etiqueta)}</h3><p class="muted">${esc(note.email)} · ${esc(note.playlist)} · Entrega ${note.revision} · ${esc(note.creado)} · ${formatWaveTime(note.segundo)}</p>
        <p style="white-space:pre-wrap">${esc(note.texto)}</p><label>Seguimiento<select data-feedback-state="${index}">${['Pendiente','En revisión','Resuelta'].map(state=>`<option ${note.estado===state?'selected':''}>${state}</option>`).join('')}</select></label>
        <label>Nota privada del productor<textarea data-feedback-note="${index}" maxlength="8000">${esc(note.nota_interna)}</textarea></label>
        <button type="button" class="alt" data-feedback-save="${index}">Guardar seguimiento</button><span data-feedback-status="${index}" role="status"></span>
        ${note.cancion_id?`<button type="button" class="alt" data-feedback-song="${index}">Ir a la producción</button>`:''}</article>`).join('')}</div>`,async()=>{for(let i=0;i<notes.length;i++)await saveNote(i,$('iterationForm'));},form=>{
        $('iterationSubmit').textContent='Guardar y cerrar';
        $('feedbackSync').onclick=async()=>{const button=$('feedbackSync');button.disabled=true;
            try{for(let i=0;i<notes.length;i++)await saveNote(i,form);await api('/api/portal/devoluciones/sincronizar',body(scope));dialogDirty=false;closeIterationDialog();await feedbackDialog(scope);}
            catch(error){$('feedbackSyncStatus').textContent=error.message+' Las devoluciones ya descargadas siguen disponibles.';button.disabled=false;}};
        form.querySelectorAll('[data-feedback-save]').forEach(button=>button.onclick=async()=>{
            const i=Number(button.dataset.feedbackSave);button.disabled=true;
            try{await saveNote(i,form);form.querySelector(`[data-feedback-status="${i}"]`).textContent='Guardado';dialogDirty=notes.some((note,index)=>note.estado!==form.querySelector(`[data-feedback-state="${index}"]`).value || note.nota_interna!==form.querySelector(`[data-feedback-note="${index}"]`).value);}
            catch(error){$('iterationError').textContent=error.message;}finally{button.disabled=false;}});
        form.querySelectorAll('[data-feedback-song]').forEach(button=>button.onclick=async()=>{const note=notes[Number(button.dataset.feedbackSong)];if(dialogDirty && !(await appConfirm({title:'Seguimiento sin guardar',message:'Hay seguimiento sin guardar. ¿Salir igualmente?',confirmLabel:'Salir'})))return;dialogDirty=false;closeIterationDialog();openSong(note.cancion_id).catch(report);});
    });
}

// ── Estado del portal: tarjeta en Configuración y avisos que dependen de él ──
// Se puede llegar siempre (barra lateral, Playlist y Configuración), aunque todavía no haya ninguna playlist.
function portalStatusText(state){
    const portal=state.portal || {};
    if(!state.config?.projectId)return ['Todavía no conectaste el portal del artista.','muted'];
    if(!state.google?.conectado)return ['El proyecto está configurado, pero falta autorizar Google en esta PC.','warn-amber'];
    if(!portal.instalado)return ['Google está conectado. Falta instalar el portal.','warn-amber'];
    if(!portal.actualizado)return ['El portal está instalado, pero su web es de una versión anterior o cambiaron tus datos públicos. Tocá Actualizar portal.','warn-amber'];
    return ['El portal está instalado y al día.','ok-green'];
}
function portalCardHtml(){
    setTimeout(()=>portalCardRefresh().catch(()=>{}),0);
    return `<section class="card upd-card" id="portalCard" aria-labelledby="portalCardTitle">
      <div><div class="eyebrow">Playlist · página web para tus artistas</div><h2 id="portalCardTitle">Portal del artista</h2>
        <p class="muted" id="portalCardState" role="status">Revisando el portal…</p></div>
      <div class="mig-card-actions" id="portalCardActions"><button class="mk-btn" onclick="portalSetupDialog().catch(report)">Configurar portal</button>
        <button class="mk-btn" onclick="portalGuideDialog()">Instructivo del portal</button></div></section>`;
}
async function portalCardRefresh(){
    const box=$('portalCardState');if(!box)return;
    const state=await api('/api/portal/config'),[text,cls]=portalStatusText(state),url=state.portal?.url;
    box.className=cls;
    box.innerHTML=esc(text)+(url&&state.portal.instalado?` Dirección: <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`:'');
    $('portalCardActions').innerHTML=`<button class="${state.portal?.instalado?'mk-btn':'btn-primary'}" onclick="portalSetupDialog().catch(report)">${state.config?.projectId?'Configurar portal':'Conectar portal'}</button>
      ${state.portal?.instalado&&state.google?.conectado?`<button class="${state.portal.actualizado?'mk-btn':'btn-primary'}" id="portalCardUpdate" onclick="portalUpdateNow(this).catch(report)">Actualizar portal</button>`:''}
      ${url&&state.portal?.instalado?`<a class="mk-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir portal</a><a class="mk-btn" href="${esc(url)}/privacidad.html" target="_blank" rel="noopener noreferrer">Ver política de privacidad</a>`:''}
      <button class="mk-btn" onclick="portalGuideDialog()">Instructivo del portal</button>`;
}
// Vuelve a subir la web del portal (sin publicar ninguna playlist): sirve después de actualizar AudioTaller o de cambiar el nombre o el contacto.
async function portalUpdateNow(button){
    const box=$('portalCardState');button.disabled=true;
    try{const result=await cloudOperation('/api/portal/instalar',{proyecto_dedicado:true},box);notify('Portal actualizado: '+result.url);}
    finally{button.disabled=false;await portalCardRefresh().catch(()=>{});}
}

// ── Inicio: indicador del Portal del artista ──
// Responde tres preguntas: ¿la página está en línea?, ¿AudioTaller puede publicar (conexión con Google)? y
// ¿qué playlists siguen disponibles para los artistas? Cada una vence por su cuenta; el sitio en sí no vence.
const homePortalDay = 86400000;
function homePortalDate(ms) { return new Date(ms).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'}); }
async function homePortalLists() {
    const lists = await api('/api/playlists').catch(() => []);
    const opts = await Promise.all(lists.map(l => api('/api/playlists/' + l.id + '/opciones').catch(() => null)));
    const now = Date.now(), active = [], expired = [];
    lists.forEach((l, i) => {
        const p = opts[i]?.publicacion; if (!p || p.estado === 'Revocado') return;
        const days = Number(opts[i].vence || 30);
        const end = days ? new Date(String(p.actualizado).replace(' ', 'T') + 'Z').getTime() + days * homePortalDay : Infinity;
        (end < now ? expired : active).push({nombre: l.nombre, end});
    });
    active.sort((a, b) => a.end - b.end);
    return {active, expired};
}
async function homePortalPaint() {
    const box = $('homePortal'); if (!box) return;
    const state = await api('/api/portal/config').catch(() => null); if (!state || !box.isConnected) return;
    if (!state.config?.projectId) {
        box.innerHTML = `<section class="card home-portal"><div class="hp-head"><span class="hp-dot off"></span><div><h2>Portal del artista</h2>
          <p class="muted">Todavía no lo conectaste. Es la página web donde tus artistas escuchan tus mezclas y te dejan devoluciones con el minuto exacto.</p></div>
          <div class="hp-actions"><button class="btn-primary" onclick="portalSetupDialog().catch(report)">Conectar portal</button><button class="mk-btn" onclick="portalGuideDialog()">Instructivo</button></div></div></section>`;
        return;
    }
    box.innerHTML = `<section class="card home-portal"><div class="hp-head"><span class="hp-dot wait"></span><div><h2>Portal del artista</h2><p class="muted">Revisando la página y la conexión con Google…</p></div></div></section>`;
    const [check, lists, budgets] = await Promise.all([api('/api/portal/verificar').catch(() => ({google: 'sin_red', sitio: 'sin_respuesta'})), homePortalLists(),
        api('/api/presupuestos').then(r => r.presupuestos).catch(() => [])]);
    if (!box.isConnected) return;
    const url = state.portal?.url || '', rows = [];
    let level = 'ok', action = '';
    const worse = next => { if (next === 'bad' || (next === 'warn' && level === 'ok')) level = next; };
    // 1. La página web (lo que ve el artista)
    if (check.sitio === 'sin_instalar') { rows.push(['bad', 'Página sin instalar', 'Instalala desde Portal del artista → Instalar / actualizar portal.']); worse('bad'); }
    else if (check.sitio === 'version_vieja') { rows.push(['warn', 'Página de una versión anterior', 'Tocá Actualizar portal para subir la portada y la política de privacidad nuevas.']); worse('warn'); action = 'update'; }
    else if (check.sitio === 'activo' && !check.actualizado) { rows.push(['warn', 'Página en línea, con datos viejos', 'Actualizaste AudioTaller o cambiaste tu nombre o tu contacto: tocá Actualizar portal.']); worse('warn'); action = 'update'; }
    else if (check.sitio === 'activo') rows.push(['ok', 'Página en línea', `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace('https://', ''))}</a> · no vence: es gratis mientras exista tu proyecto.`]);
    else { rows.push(['warn', 'La página no respondió', 'Puede ser tu Internet. Probá abrirla en el navegador.']); worse('warn'); }
    // 2. La conexión de AudioTaller con tu Google: sirve para publicar y traer devoluciones, no para que el artista escuche
    if (check.google === 'ok') {
        const until = !check.produccion && check.autorizado ? ` Como tu app de Google está «En prueba», vence cerca del ${homePortalDate(check.autorizado * 1000 + 7 * homePortalDay)}: ese día tocá Reconectar Google.` : '';
        rows.push(['ok', 'Google conectado', 'AudioTaller puede publicar y traer devoluciones.' + until]);
    } else if (check.google === 'vencida' || check.google === 'sin_conectar') {
        rows.push(['bad', check.google === 'vencida' ? 'La conexión con Google venció' : 'Google sin conectar', 'Los artistas siguen escuchando lo ya publicado, pero no podés publicar ni traer devoluciones hasta reconectar.']);
        worse('bad'); action = 'google';
    } else { rows.push(['warn', 'No se pudo revisar Google', 'Sin Internet o Google no respondió.']); worse('warn'); }
    // 3. Las playlists publicadas: cada una vence a los días que elegiste al publicarla
    const next = lists.active[0];
    if (lists.active.length) rows.push([next.end - Date.now() < 3 * homePortalDay ? 'warn' : 'ok', countLabel(lists.active.length, 'playlist disponible', 'playlists disponibles'),
        next.end === Infinity ? 'Sin vencimiento.' : `La próxima en vencer: «${esc(next.nombre)}», el ${homePortalDate(next.end)}. Para extenderla, volvé a publicarla.`]);
    if (lists.expired.length) rows.push(['muted', countLabel(lists.expired.length, 'playlist vencida', 'playlists vencidas'), 'El artista ya no la ve. Volvé a publicarla con la contraseña vacía y se reactiva con el mismo enlace.']);
    if (!lists.active.length && !lists.expired.length) rows.push(['muted', 'Sin playlists publicadas', 'Publicá una desde Playlist para compartirla con un artista.']);
    // 4. Presupuestos en el portal: qué respondió cada uno (se revisa solo cada algunos minutos).
    const shared = budgets.filter(b => b.en_portal);
    const verb = {aceptado: 'aceptó', rechazado: 'rechazó', ajuste: 'pidió un ajuste'};
    const answerText = b => b.respuestas.length ? b.respuestas.map(a => `${esc(a.email.split('@')[0])} ${verb[a.decision] || ''}${a.comentario ? ` («${esc(a.comentario.slice(0, 80))}»)` : ''}`).join('; ')
        + (b.destinatarios > b.respuestas.length ? ` · faltan ${b.destinatarios - b.respuestas.length}` : '') : 'sin respuesta todavía';
    if (shared.length) {
        const level2 = shared.some(b => ['Ajuste pedido', 'Rechazado'].includes(b.estado)) ? 'warn' : 'ok';
        rows.push([level2, countLabel(shared.length, 'presupuesto en el portal', 'presupuestos en el portal'),
            shared.slice(0, 5).map(b => `<span class="hp-budget"><button class="link" onclick="bud.sel='${b.id}';go('budgetsPane')">${esc(b.titulo)}${b.cliente ? ' · ' + esc(b.cliente) : ''}</button> <b class="bud-state ${BUD_STATES[b.estado] || ''}">${esc(b.estado)}</b> ${answerText(b)}</span>`).join('')
            + (shared.length > 5 ? '…' : '') + ` <button class="link" onclick="go('portalPane')">Ver todo lo compartido</button>`]);
    }
    const title = {ok: 'Activo', warn: 'Necesita atención', bad: 'Acción necesaria'}[level];
    if (action === 'google' && !state.google?.cliente) action = 'setup';
    const primary = action === 'setup' ? '<button class="btn-primary" onclick="portalSetupDialog().catch(report)">Completar la conexión</button>' : action === 'google' ? '<button class="btn-primary" onclick="homePortalReconnect(this).catch(report)">Reconectar Google</button>'
        : action === 'update' ? '<button class="btn-primary" onclick="homePortalUpdate(this).catch(report)">Actualizar portal</button>' : '';
    const canUpdate = action !== 'update' && state.portal?.instalado && check.google === 'ok';
    box.innerHTML = `<section class="card home-portal hp-${level}" aria-labelledby="homePortalTitle"><div class="hp-head"><span class="hp-dot ${level}"></span>
        <div><h2 id="homePortalTitle">Portal del artista <span class="hp-state">${title}</span></h2><p class="muted" id="homePortalMsg" role="status"></p></div>
        <div class="hp-actions">${primary}${url && state.portal?.instalado ? `<a class="mk-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir portal</a>` : ''}
          ${canUpdate ? '<button class="mk-btn" onclick="homePortalUpdate(this).catch(report)">Actualizar portal</button>' : ''}
          ${check.google === 'ok' ? '<button class="mk-btn" onclick="portalSyncNow(this).catch(report)" title="Trae las devoluciones de las playlists y las respuestas de los presupuestos. También se hace solo cada 5 minutos.">Revisar respuestas del portal</button>' : ''}
          <button class="mk-btn" onclick="portalSetupDialog().catch(report)">Configurar</button></div></div>
      <ul class="hp-rows">${rows.map(([cls, head, text]) => `<li><i class="hp-dot ${cls}"></i><b>${head}</b><span>${text}</span></li>`).join('')}</ul></section>`;
}
async function homePortalReconnect(button) {
    button.disabled = true; $('homePortalMsg').textContent = 'Se abrió el navegador: elegí tu cuenta y aceptá los permisos…';
    await api('/api/portal/google/conectar', body({}));
    for (let i = 0; i < 330; i++) { const next = await api('/api/portal/config'); if (!next.google.esperando) break; await cloudDelay(); }
    await homePortalPaint();
}
async function homePortalUpdate(button) {
    button.disabled = true;
    try { await cloudOperation('/api/portal/instalar', {proyecto_dedicado: true}, $('homePortalMsg')); notify('Portal actualizado'); }
    catch (error) { if ($('homePortalMsg')) $('homePortalMsg').textContent = error.message; button.disabled = false; return; }
    await homePortalPaint();
}

// ── Compartir accesos del portal (presupuestos y playlists) ──
// Nada se envía solo: WhatsApp y el correo se abren con el mensaje armado para que el productor lo revise y lo mande.
function openExternal(url) {
    if (window.pywebview?.api?.open_link) return window.pywebview.api.open_link(url);
    window.open(url, '_blank', 'noopener');
}
function portalShareLinks(access, text, subject) {
    const phone = String(access.telefono || '').replace(/\D/g, '');
    const enc = encodeURIComponent;
    return {
        wa: phone ? `https://wa.me/${phone}?text=${enc(text)}` : `https://wa.me/?text=${enc(text)}`,
        mail: `mailto:${access.email}?subject=${enc(subject)}&body=${enc(text)}`,
        gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(access.email)}&su=${enc(subject)}&body=${enc(text)}`,
    };
}
function portalShareButtons(index) {
    return `<span class="share-btns"><button type="button" class="mk-btn" data-share="wa" data-i="${index}" title="Abre WhatsApp con el mensaje listo">WhatsApp</button>
      <button type="button" class="mk-btn" data-share="mail" data-i="${index}" title="Abre tu programa de correo (Outlook, Mail…) con el mensaje listo, sin enviarlo">Correo</button>
      <button type="button" class="mk-btn" data-share="gmail" data-i="${index}" title="Abre Gmail en el navegador con el mensaje listo, sin enviarlo">Gmail</button>
      <button type="button" class="mk-btn" data-share="copy" data-i="${index}">Copiar</button></span>`;
}
function bindPortalShare(root, accesses, textOf, subject) {
    root.querySelectorAll('[data-share]').forEach(btn => btn.onclick = async () => {
        const access = accesses[Number(btn.dataset.i)], text = textOf(access), links = portalShareLinks(access, text, subject);
        if (btn.dataset.share === 'copy') {
            try { await navigator.clipboard.writeText(text); btn.textContent = '✓ Copiado'; }
            catch { appAlert({title: 'Invitación', message: text}); }
            return;
        }
        openExternal(links[btn.dataset.share]);
    });
}

// ── Respuestas del portal: devoluciones y presupuestos ──
// Se revisan solas cada 5 minutos mientras AudioTaller está abierto (y al abrir Inicio), así el estado de cada
// presupuesto cambia sin hacer nada. El botón «Revisar respuestas del portal» lo hace en el momento.
const portalSync = {last: 0, busy: false};
async function portalSyncRun(manual) {
    if (portalSync.busy) return null;
    portalSync.busy = true;
    try {
        const r = await api('/api/portal/sincronizar', body({}));
        portalSync.last = Date.now();
        const news = r.presupuestos.map(p => p.texto + (p.comentario ? `: «${p.comentario}»` : ''));
        if (r.devoluciones) news.unshift(countLabel(r.devoluciones, 'devolución nueva', 'devoluciones nuevas'));
        if (news.length) notify('Portal: ' + news.join(' · '));
        else if (manual) notify(r.errores.length ? r.errores.join(' · ') : 'Sin respuestas nuevas en el portal.');
        if (news.length || manual) {
            const page = document.body.dataset.page;
            if (page === 'home') homePortalPaint().catch(() => {});
            if (page === 'budgetsPane' && typeof renderBudgetsPane === 'function') renderBudgetsPane(bud.sel).catch(() => {});
            if (page === 'portalPane' && typeof renderPortalPane === 'function') renderPortalPane().catch(() => {});
            if (page === 'feedbackPane' && typeof renderFeedbackPane === 'function') renderFeedbackPane();
        }
        return r;
    } finally { portalSync.busy = false; }
}
async function portalSyncNow(button) {
    if (button) { button.disabled = true; button.textContent = 'Revisando…'; }
    try { await portalSyncRun(true); } finally { if (button?.isConnected) { button.disabled = false; button.textContent = 'Revisar respuestas del portal'; } }
}
async function portalSyncAuto() {
    if (Date.now() - portalSync.last < 4 * 60 * 1000) return;
    const state = await api('/api/portal/config').catch(() => null);
    if (!state?.portal?.instalado || !state.google?.conectado) return;
    portalSyncRun(false).catch(() => {});
}
setTimeout(() => portalSyncAuto().catch(() => {}), 20000);
setInterval(() => portalSyncAuto().catch(() => {}), 5 * 60 * 1000);
