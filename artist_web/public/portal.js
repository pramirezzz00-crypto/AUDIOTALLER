// Portal de escucha del artista. Página estática sin secretos del productor: Firebase Auth y las
// reglas de Firestore controlan el acceso; los audios se leen por enlace público de Drive.
// Todo dato que llega de Firestore se muestra como texto (textContent), nunca como HTML.
'use strict';
const el = id => document.getElementById(id);
const portalId = location.pathname.split('/').filter(Boolean).at(-1);
const STATUS = {Pendiente: 'pendiente', 'En revisión': 'en-revision', Resuelta: 'resuelta', 'Sin cambios': 'sin-cambios'};
const STATUS_LABEL = {Pendiente: 'Pendiente', 'En revisión': 'En revisión', Resuelta: 'Resuelto', 'Sin cambios': 'Sin cambios'};
const STATUS_COLOR = {Pendiente: 'var(--bad)', 'En revisión': 'var(--warn)', Resuelta: 'var(--ok)', 'Sin cambios': 'var(--blue)'};
let config, account = null, data = null, items = [], notes = [], replies = {}, signature = '';
let current = 0, abSide = 'B', abPair = null, stampSec = 0, general = false, sending = false, seenAt = '';
const audio = el('audio');

const clock = s => { s = Math.max(0, Math.floor(Number(s) || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const showError = message => { el('error').textContent = message || ''; };
const sessionKey = () => 'audiotaller-artist-' + config.projectId;
const seenKey = () => 'audiotaller-seen-' + portalId;
const driveUrl = id => 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media&key=' + encodeURIComponent(config.driveApiKey);
const validDrive = id => /^[a-zA-Z0-9_-]{1,200}$/.test(id || '');
const plain = doc => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, Object.values(v)[0]]));
const store = {get: (k, s = localStorage) => { try { return s.getItem(k); } catch { return null; } }, set: (k, v, s = localStorage) => { try { s.setItem(k, v); } catch {} }, del: (k, s = localStorage) => { try { s.removeItem(k); } catch {} }};

// ── Acceso ──
async function authCall(operation, values) {
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + operation + '?key=' + encodeURIComponent(config.apiKey),
        {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values)});
    const result = await response.json();
    if (!response.ok) throw Error('No se pudo ingresar. Revisá correo y contraseña o consultá a tu productor.');
    return result;
}
function saveAccount(value) { account = value; store.set(sessionKey(), JSON.stringify(value), sessionStorage); showHomeLink(); }
function showHomeLink() { const link = el('homeLink'); if (link) link.hidden = !account || /^\/(index\.html)?$/.test(location.pathname); }
// Si la sesión ya está abierta no se muestra el ingreso mientras carga (antes aparecía un segundo y entraba sola).
function revealAccessIfEmpty() { if (!el('app').hidden || el('budgetRoot') || el('homeRoot')) return; el('access').hidden = false; }
async function refreshAccount() {
    if (!account || account.expires > Date.now() + 60000) return;
    const response = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(config.apiKey),
        {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({grant_type: 'refresh_token', refresh_token: account.refreshToken})});
    const value = await response.json();
    if (!response.ok) { logout(); throw Error('La sesión venció. Volvé a ingresar.'); }
    saveAccount({...account, idToken: value.id_token, refreshToken: value.refresh_token, expires: Date.now() + Number(value.expires_in) * 1000});
}
function logout() {
    audio.pause(); audio.removeAttribute('src'); account = null; data = null; signature = '';
    store.del(sessionKey(), sessionStorage);
    el('app').hidden = true; el('access').hidden = false; el('logout').hidden = true; el('who').textContent = ''; el('notice').hidden = true; showHomeLink();
    if (el('homeRoot') || el('budgetRoot')) location.reload();   // Mi portal y presupuestos: se vuelve a la portada limpia
}
el('accessForm').onsubmit = async event => {
    event.preventDefault(); el('login').disabled = true; showError('');
    try {
        const email = el('email').value.trim();
        const value = await authCall('signInWithPassword', {email, password: el('password').value, returnSecureToken: true});
        saveAccount({idToken: value.idToken, refreshToken: value.refreshToken, uid: value.localId, email, expires: Date.now() + Number(value.expiresIn) * 1000});
        el('password').value = ''; await load();
    } catch (error) { showError(error.message); } finally { el('login').disabled = false; }
};
el('logout').onclick = logout;
el('forgot').onclick = async () => {
    const email = el('email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { el('forgotMsg').textContent = 'Escribí tu correo arriba y tocá de nuevo «¿Olvidaste tu contraseña?».'; el('email').focus(); return; }
    if (!config?.apiKey) return;
    el('forgot').disabled = true;
    try {
        await fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=' + encodeURIComponent(config.apiKey),
            {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({requestType: 'PASSWORD_RESET', email})});
        el('forgotMsg').textContent = 'Si ese correo tiene acceso, te llegó un mail para elegir una contraseña nueva (mirá también en Spam). Si no llega, pedile al estudio que te genere una.';
    } catch { el('forgotMsg').textContent = 'No se pudo conectar. Revisá tu Internet y volvé a intentar.'; }
    finally { el('forgot').disabled = false; }
};

// ── Datos ──
async function firestore(path, options = {}) {
    await refreshAccount();
    return fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents/' + path,
        {...options, headers: {Authorization: 'Bearer ' + account.idToken, ...(options.headers || {})}, cache: 'no-store'});
}
async function load() {
    if (!account || sending) return;
    if (BUDGET_MODE) return loadBudget().catch(error => showError(error.message));
    if (HOME_MODE) return loadHome().catch(error => showError(error.message));
    try {
        const response = await firestore('portals/' + portalId);
        if (!response.ok) throw Error('Esta playlist venció, fue revocada o no corresponde a tu cuenta. Consultá a tu productor.');
        const doc = await response.json();
        const next = plain(doc);
        if (next.revoked || Date.parse(next.expiresAt) <= Date.now()) throw Error('Esta entrega ya no está vigente. Pedile a tu productor que la renueve.');
        await loadNotes();
        if (doc.updateTime === signature) { renderSide(); renderTracks(); return; }
        const first = !signature;
        signature = doc.updateTime; data = next;
        try { replies = JSON.parse(data.replies || '{}') || {}; } catch { replies = {}; }
        items = (JSON.parse(data.items || '[]') || []).filter(item => validDrive(item.driveId));
        if (/^#[a-f0-9]{6}$/i.test(data.color || '')) document.documentElement.style.setProperty('--accent', data.color);
        el('access').hidden = true; el('app').hidden = false; el('logout').hidden = false;
        el('who').textContent = account.email || '';
        el('sharedBy').textContent = '· compartido por ' + (data.producerName || 'tu productor') + ' · AudioTaller';
        el('title').textContent = data.title || 'Playlist';
        const until = new Date(data.expiresAt).toLocaleDateString('es-AR', {day: 'numeric', month: 'short'});
        const albums = [...new Set(items.map(i => i.disco).filter(Boolean))], artists = [...new Set(items.map(i => i.artista).filter(Boolean))];
        el('meta').textContent = [...albums, ...artists, items.length + (items.length === 1 ? ' audio' : ' audios'), data.noExpiry ? '' : 'disponible hasta el ' + until].filter(Boolean).join(' · ');
        el('expires').textContent = data.noExpiry ? '' : 'Este enlace vence el ' + until + '.';
        document.title = (data.title || 'Playlist') + ' · Portal de escucha';
        if (first) { seenAt = store.get(seenKey()) || ''; pick(Math.max(0, items.findIndex(i => notesFor(i).some(n => isFresh(n))))); }
        else if (!items[current]) pick(0); else { renderTracks(); renderSide(); setupAB(); }
        showNotice(); showError('');
    } catch (error) { showError(error.message); }
}
async function loadNotes() {
    let token = '', all = [];
    do {
        const query = new URLSearchParams({pageSize: '100'}); if (token) query.set('pageToken', token);
        const response = await firestore('portals/' + portalId + '/feedback?' + query);
        if (!response.ok) throw Error('No se pudieron cargar tus devoluciones.');
        const page = await response.json();
        all.push(...(page.documents || []).map(doc => ({...plain(doc), id: doc.name.split('/').at(-1)})));
        token = page.nextPageToken || '';
    } while (token);
    notes = all.filter(n => typeof n.body === 'string');
}
const reply = n => replies[n.id] || null;
const statusOf = n => (reply(n)?.status in STATUS) ? reply(n).status : 'Pendiente';
const isFresh = n => { const r = reply(n); return !!r && (r.reply || r.status !== 'Pendiente') && (!seenAt || String(r.repliedAt || '') > seenAt); };
const notesFor = item => notes.filter(n => n.songId ? n.songId === item.cancionId : n.audioId === item.id).sort((a, b) => (a.general ? -1 : 0) - (b.general ? -1 : 0) || Number(a.positionSeconds) - Number(b.positionSeconds));
const versionOf = label => String(label || '').split(' · ').slice(1, 3).filter(Boolean).join(' ') || 'una versión anterior';

function showNotice() {
    const fresh = notes.filter(isFresh);
    const box = el('notice');
    if (!fresh.length) { box.hidden = true; return; }
    box.replaceChildren();
    const text = node('span');
    text.append(node('b', '', (data.producerName || 'Tu productor') + ' respondió ' + fresh.length + (fresh.length === 1 ? ' devolución' : ' devoluciones')),
        document.createTextNode(fresh.some(n => reply(n)?.resolvedDriveId) ? '. Podés escuchar el antes y el después.' : '.'));
    const go = node('button', 'primary', 'Ver respuestas');
    go.onclick = () => { const i = items.findIndex(item => notesFor(item).some(isFresh)); if (i >= 0) pick(i); el('notes').scrollIntoView({behavior: 'smooth'}); markSeen(); };
    const close = node('button', 'link', 'Entendido'); close.onclick = markSeen;
    box.append(text, node('span', 'row')); box.lastChild.append(go, close); box.hidden = false;
}
function markSeen() {
    const latest = Object.values(replies).map(r => String(r.repliedAt || '')).sort().at(-1) || new Date().toISOString();
    store.set(seenKey(), latest); el('notice').hidden = true;
    setTimeout(() => { seenAt = latest; renderSide(); renderTracks(); }, 4000);
}

// ── Lista de audios ──
function renderTracks() {
    const box = el('tracks'); box.replaceChildren();
    items.forEach((item, i) => {
        const row = node('button', 'tr trk' + (i === current ? ' on' : ''));
        row.setAttribute('role', 'row'); row.setAttribute('aria-current', i === current ? 'true' : 'false');
        const mine = notesFor(item), fresh = mine.filter(isFresh).length;
        const counts = {}; mine.forEach(n => { counts[statusOf(n)] = (counts[statusOf(n)] || 0) + 1; });
        const summary = fresh ? fresh + (fresh === 1 ? ' respuesta nueva' : ' respuestas nuevas')
            : Object.entries(counts).map(([k, v]) => v + ' ' + STATUS_LABEL[k].toLowerCase()).join(' · ') || 'Sin devoluciones';
        const name = node('span'); name.append(node('b', '', item.titulo || item.nombre), node('small', '', [item.clase, item.version].filter(Boolean).join(' ') + (isNewVersion(item) ? ' · nueva versión' : '')));
        row.append(node('span', 'mono', String(i + 1)), name, node('span', 'sum' + (fresh ? ' new' : ''), summary), node('span', 'r mono', clock(item.duracion)));
        row.onclick = () => pick(i);
        box.append(row);
    });
}
const isNewVersion = item => Object.values(replies).some(r => r.resolvedAudioId === item.id || r.resolvedDriveId === item.driveId);

// ── Reproductor ──
function pick(i) {
    current = i; const item = items[i]; if (!item) return;
    audio.pause(); abPair = null; abSide = 'B'; abReset(); loopClear();
    audio.src = driveUrl(item.driveId);
    el('nowTitle').textContent = [item.titulo, [item.clase, item.version].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    el('nowTag').hidden = !isNewVersion(item);
    el('tDur').textContent = clock(item.duracion); el('tNow').textContent = '0:00';
    if (!data.allowDownload) audio.setAttribute('controlsList', 'nodownload');
    setStamp(0); setGeneral(false);
    renderTracks(); renderSide(); setupAB(); drawWave();
}
function setupAB(pair) {
    const item = items[current];
    if (pair) abPair = pair;
    if (!abPair) {
        const older = notesFor(item).find(n => validDrive(n.driveId) && n.driveId !== item.driveId);
        abPair = older ? {a: older.driveId, aLabel: versionOf(older.audioLabel), b: item.driveId, bLabel: [item.clase, item.version].filter(Boolean).join(' ') || 'actual'} : null;
    }
    el('ab').hidden = !abPair;
    if (!abPair) return;
    // La versión A suena en paralelo, silenciada: cambiar A/B es instantáneo y en el mismo punto.
    if (abShadow.dataset.url !== driveUrl(abPair.a)) { abShadow.dataset.url = driveUrl(abPair.a); abShadow.src = driveUrl(abPair.a); }
    audio.muted = abSide === 'A'; abShadow.muted = abSide !== 'A';
    if (!audio.paused) abFollow();
    el('abA').textContent = 'A · ' + abPair.aLabel; el('abB').textContent = 'B · ' + abPair.bLabel;
    el('abA').classList.toggle('on', abSide === 'A'); el('abB').classList.toggle('on', abSide === 'B');
}
// ── A/B sin hueco: el reproductor principal tiene la versión B y abShadow la A; suenan juntas y se oye una ──
const abShadow = new Audio(); abShadow.preload = 'auto'; abShadow.muted = true;
let abTimer = 0;
function abReset() { clearInterval(abTimer); abShadow.pause(); abShadow.removeAttribute('src'); abShadow.dataset.url = ''; abShadow.load(); audio.muted = false; }
function abFollow() {
    clearInterval(abTimer);
    if (!abPair || !abShadow.dataset.url) return;
    abShadow.currentTime = audio.currentTime || 0; abShadow.play().catch(() => {});
    abTimer = setInterval(() => {
        if (audio.paused) { abShadow.pause(); clearInterval(abTimer); return; }
        // Se corrige la que no se escucha, así el ajuste no se oye.
        const heard = abSide === 'A' ? abShadow : audio, other = heard === audio ? abShadow : audio;
        if (other.seeking || other.readyState < 2) return;
        if (other.paused) other.play().catch(() => {});
        if (Math.abs(other.currentTime - heard.currentTime) > 0.03) other.currentTime = heard.currentTime + 0.02;
    }, 250);
}
function switchAB(side) {
    if (!abPair || side === abSide) return;
    const heard = abSide === 'A' ? abShadow : audio, next = side === 'A' ? abShadow : audio;
    if (Math.abs(next.currentTime - heard.currentTime) > 0.05) next.currentTime = heard.currentTime;
    abSide = side; setupAB();
}
// ── Bucle: el artista marca una sección y la repite alternando A/B las veces que quiera ──
const loop = {a: null, b: null, on: false};
function loopClear() { loop.a = loop.b = null; loop.on = false; loopPaint(); }
function loopPaint() {
    const set = loop.a !== null && loop.b !== null;
    el('loopIn').textContent = loop.a === null ? '[ Inicio' : '[ ' + clock(loop.a);
    el('loopOut').textContent = loop.b === null ? 'Fin ]' : clock(loop.b) + ' ]';
    el('loopToggle').disabled = !set; el('loopToggle').setAttribute('aria-pressed', String(loop.on && set));
    el('loopToggle').classList.toggle('on', loop.on && set);
}
function loopSet(which) {
    const t = Math.max(0, abSide === 'A' ? abShadow.currentTime : audio.currentTime || 0);
    if (which === 'a') { loop.a = t; if (loop.b !== null && loop.b <= t + 0.5) loop.b = null; }
    else { if (loop.a === null) loop.a = Math.max(0, t - 8); loop.b = Math.max(loop.a + 0.5, t); loop.on = true; }
    loopPaint(); drawWave();
}
el('loopIn').onclick = () => loopSet('a'); el('loopOut').onclick = () => loopSet('b');
el('loopToggle').onclick = () => { loop.on = !loop.on; if (loop.on && (audio.currentTime < loop.a || audio.currentTime > loop.b)) seek(loop.a); loopPaint(); drawWave(); };
// Temporizador (no requestAnimationFrame): sigue funcionando aunque la pestaña quede en segundo plano.
setInterval(() => {
    if (loop.on && loop.a !== null && loop.b !== null && !audio.paused && audio.currentTime >= loop.b) seek(loop.a);
}, 40);
el('abA').onclick = () => switchAB('A'); el('abB').onclick = () => switchAB('B');
function drawWave() {
    const wave = el('wave'), item = items[current]; wave.replaceChildren();
    const duration = audio.duration || item.duracion || 1, pos = (audio.currentTime || 0) / duration;
    const peaks = Array.isArray(item.peaks) && item.peaks.length ? item.peaks : null;
    wave.classList.toggle('flat', !peaks);
    const top = peaks ? Math.max(...peaks.map(Number), 0.01) : 1;
    if (peaks) peaks.forEach((v, k) => { const bar = node('i', k / peaks.length < pos ? 'p' : ''); bar.style.height = Math.max(6, Number(v) / top * 100) + '%'; wave.append(bar); });
    else { wave.append(node('span', 'bar')); const fill = node('span', 'fill'); fill.style.width = (pos * 100) + '%'; wave.append(fill); }
    if (loop.a !== null && loop.b !== null) {
        const zone = node('span', 'loopzone' + (loop.on ? ' on' : ''));
        zone.style.left = (loop.a / duration * 100) + '%'; zone.style.width = ((loop.b - loop.a) / duration * 100) + '%'; wave.append(zone);
    }
    const head = node('span', 'head'); head.style.left = (pos * 100) + '%'; wave.append(head);
    notesFor(item).filter(n => !n.general && Number(n.positionSeconds) > 0).forEach(n => {
        const mk = node('button', 'mk'); mk.style.left = Math.min(100, Number(n.positionSeconds) / duration * 100) + '%';
        mk.style.background = STATUS_COLOR[statusOf(n)]; mk.title = clock(n.positionSeconds) + ' · ' + STATUS_LABEL[statusOf(n)] + ' · ' + n.body.slice(0, 80);
        mk.setAttribute('aria-label', 'Ir a tu devolución en ' + clock(n.positionSeconds));
        mk.onclick = event => { event.stopPropagation(); seek(Math.max(0, Number(n.positionSeconds) - 3)); };
        wave.append(mk);
    });
    wave.setAttribute('aria-valuenow', String(Math.round(audio.currentTime || 0))); wave.setAttribute('aria-valuemax', String(Math.round(duration)));
}
function seek(sec) {
    const d = audio.duration || items[current]?.duracion || 0, t = Math.max(0, Math.min(d || sec, sec));
    audio.currentTime = t; if (abShadow.dataset.url) abShadow.currentTime = t;
    setStamp(t); drawWave();
}
el('wave').addEventListener('pointerdown', event => {
    const rect = el('wave').getBoundingClientRect(), d = audio.duration || items[current]?.duracion || 0;
    if (!d) return; seek((event.clientX - rect.left) / rect.width * d);
});
el('wave').addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') { seek((audio.currentTime || 0) + 5); event.preventDefault(); }
    if (event.key === 'ArrowLeft') { seek((audio.currentTime || 0) - 5); event.preventDefault(); }
});
function togglePlay() { if (audio.paused) audio.play().catch(() => showError('No se pudo reproducir este audio. Reintentá o avisale a tu productor.')); else audio.pause(); }
el('play').onclick = togglePlay;
el('heroPlay').onclick = () => { if (!audio.src) pick(0); togglePlay(); };
el('back5').onclick = () => seek((audio.currentTime || 0) - 5);
audio.addEventListener('play', () => { abFollow(); el('play').textContent = '❚❚'; el('play').setAttribute('aria-label', 'Pausar'); el('heroPlay').textContent = '❚❚'; });
audio.addEventListener('pause', () => { clearInterval(abTimer); abShadow.pause(); el('play').textContent = '▶'; el('play').setAttribute('aria-label', 'Reproducir'); el('heroPlay').textContent = '▶'; if (!general) setStamp(audio.currentTime); });
audio.addEventListener('timeupdate', () => { el('tNow').textContent = clock(audio.currentTime); if (!general && !audio.paused) setStamp(audio.currentTime); drawWave(); });
audio.addEventListener('loadedmetadata', () => { el('tDur').textContent = clock(audio.duration); drawWave(); });
audio.addEventListener('ended', () => { if (current < items.length - 1 && abSide === 'B') { pick(current + 1); audio.play().catch(() => {}); } });
audio.addEventListener('error', () => { if (audio.getAttribute('src')) showError('No se pudo reproducir este audio. Reintentá o avisale a tu productor.'); });

// ── Comentar ──
function setStamp(sec) { stampSec = Math.max(0, sec || 0); if (!general) el('stamp').textContent = clock(stampSec); }
function setGeneral(on) {
    general = on; el('general').setAttribute('aria-pressed', String(on));
    el('stamp').textContent = on ? 'General' : clock(stampSec); el('stamp').classList.toggle('general', on);
    el('text').placeholder = on ? 'Escribí un comentario general sobre este audio…' : 'Escribí tu devolución sobre este momento…';
}
el('general').onclick = () => setGeneral(!general);
el('minus').onclick = () => { if (general) setGeneral(false); setStamp(stampSec - 1); };
el('plus').onclick = () => { if (general) setGeneral(false); setStamp(stampSec + 1); };
el('text').addEventListener('focus', () => { if (!audio.paused) audio.pause(); });
el('text').addEventListener('input', () => store.set('audiotaller-draft-' + portalId + '-' + (items[current]?.id || ''), el('text').value, sessionStorage));
el('composer').onsubmit = async event => {
    event.preventDefault();
    const text = el('text').value.trim(), item = items[current];
    if (!text || !item) return;
    if (!data.revision || !item.cancionId) { el('sendStatus').textContent = 'Tu productor tiene que volver a publicar esta playlist para habilitar devoluciones.'; return; }
    sending = true; el('send').disabled = true; el('sendStatus').textContent = 'Enviando…';
    const messageId = crypto.randomUUID();
    const name = 'projects/' + config.projectId + '/databases/(default)/documents/portals/' + portalId + '/feedback/' + messageId;
    try {
        await refreshAccount();
        const playing = abSide === 'A' && abPair ? {driveId: abPair.a} : null;
        const target = playing ? (notesFor(item).find(n => n.driveId === playing.driveId) || null) : null;
        // Se comenta siempre la versión actual de la playlist; si estabas en A, se aclara en el texto.
        const body = target ? text + '\n(escuchando la versión anterior: ' + versionOf(target.audioLabel) + ')' : text;
        const fields = {artistUid: {stringValue: account.uid}, audioId: {stringValue: item.id}, songId: {stringValue: item.cancionId},
            driveId: {stringValue: item.driveId}, revision: {integerValue: String(data.revision)},
            audioLabel: {stringValue: [item.titulo, item.clase, item.version, item.nombre].filter(Boolean).join(' · ')},
            body: {stringValue: body.slice(0, 4000)}, positionSeconds: {doubleValue: general ? 0 : stampSec}, general: {booleanValue: general}};
        const response = await fetch('https://firestore.googleapis.com/v1/projects/' + config.projectId + '/databases/(default)/documents:commit',
            {method: 'POST', headers: {Authorization: 'Bearer ' + account.idToken, 'Content-Type': 'application/json'},
             body: JSON.stringify({writes: [{update: {name, fields}, currentDocument: {exists: false}, updateTransforms: [{fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'}]}]})});
        if (!response.ok) throw Error('No se pudo enviar. La entrega puede haber cambiado o vencido. Tu texto se conserva: reintentá o consultá a tu productor.');
        el('text').value = ''; store.del('audiotaller-draft-' + portalId + '-' + item.id, sessionStorage);
        el('sendStatus').textContent = '✓ Devolución enviada' + (general ? ' como comentario general.' : ' en el minuto ' + clock(stampSec) + '.') + ' Tu productor la ve en AudioTaller.';
        setGeneral(false); await loadNotes(); renderSide(); renderTracks(); drawWave();
    } catch (error) { el('sendStatus').textContent = error.message || 'No se pudo conectar. Tu texto se conserva.'; }
    finally { sending = false; el('send').disabled = false; }
};

// ── Panel de devoluciones ──
function renderSide() {
    const item = items[current]; if (!item) return;
    const mine = notesFor(item);
    el('sideTitle').textContent = (bandMembers() ? 'Devoluciones de la banda en «' : 'Tus devoluciones en «') + (item.titulo || item.nombre) + '»';
    const counts = el('counts'); counts.replaceChildren();
    Object.keys(STATUS).forEach(k => { const n = mine.filter(x => statusOf(x) === k).length; if (!n) return;
        const c = node('span'); const dot = node('i'); dot.style.background = STATUS_COLOR[k]; c.append(dot, document.createTextNode(n + ' ' + STATUS_LABEL[k].toLowerCase())); counts.append(c); });
    const box = el('notes'); box.replaceChildren();
    if (!mine.length) box.append(node('p', 'muted', 'Todavía no dejaste devoluciones en este audio. Pausá en el momento que quieras comentar y escribí abajo.'));
    mine.forEach(n => {
        const st = statusOf(n), r = reply(n);
        const card = node('article', 'note s-' + STATUS[st] + (isFresh(n) ? ' fresh' : ''));
        const head = node('div', 'note-head');
        const time = node('button', 'note-time', n.general ? 'General' : clock(n.positionSeconds));
        time.title = 'Escuchar desde este momento';
        time.onclick = () => { if (!n.general) { seek(Math.max(0, Number(n.positionSeconds) - 3)); audio.play().catch(() => {}); } };
        head.append(time, node('span', 'st s-' + STATUS[st], STATUS_LABEL[st]));
        if (isFresh(n)) head.append(node('span', 'tag', 'respuesta nueva'));
        head.append(node('span', 'when', 'comentado en ' + versionOf(n.audioLabel)));
        const author = authorOf(n);
        if (author) head.append(node('span', 'author', author));
        card.append(head, node('p', '', n.body));
        if (r && r.reply) { const rp = node('p', 'reply'); rp.append(node('b', '', '↳ ' + (data.producerName || 'Productor') + ': '), document.createTextNode(r.reply)); card.append(rp); }
        if (r && validDrive(r.resolvedDriveId) && validDrive(n.driveId) && r.resolvedDriveId !== n.driveId) {
            const ba = node('button', 'ghost ba', '▶ Escuchar antes / después');
            ba.onclick = () => {
                // El principal lleva «después» (B) y el paralelo «antes» (A): se arranca escuchando A, en el minuto comentado.
                abSide = 'A'; loopClear();
                const start = n.general ? 0 : Math.max(0, Number(n.positionSeconds) - 3);
                audio.src = driveUrl(r.resolvedDriveId);
                setupAB({a: n.driveId, aLabel: 'Antes · ' + versionOf(n.audioLabel), b: r.resolvedDriveId, bLabel: 'Después · ' + (r.resolvedLabel || 'versión nueva')});
                audio.addEventListener('loadedmetadata', () => {
                    audio.currentTime = start; abShadow.currentTime = start;
                    if (!n.general) { loop.a = start; loop.b = start + 12; loop.on = true; loopPaint(); }
                    audio.play().catch(() => {});
                }, {once: true});
                audio.load();
                el('player').scrollIntoView({behavior: 'smooth', block: 'center'});
                el('sendStatus').textContent = 'Comparando en bucle: tocá A y B para alternar en el mismo momento. Mové el inicio y el fin con [ y ].';
            };
            card.append(ba);
        }
        box.append(card);
    });
}

// ── Inicio ──
// /f/<id> es el formulario de datos del artista; /p/<id> la playlist de escucha.
const FORM_MODE = location.pathname.startsWith('/f/');
// /b/<id>: presupuesto que el productor compartió para aceptarlo, rechazarlo o pedir un ajuste.
const BUDGET_MODE = location.pathname.startsWith('/b/');
// La raíz del sitio es la presentación pública del estudio (la piden Google y los artistas): sin enlace de playlist no hay ingreso.
const HOME_MODE = !FORM_MODE && /^\/(index\.html)?$/.test(location.pathname);
if (FORM_MODE) startArtistForm();
else if (HOME_MODE) (async () => {
    // Portada: presentación del estudio y, debajo, el ingreso de cada artista a «Mi portal» (sus playlists y presupuestos).
    try {
        config = await (await fetch('/config.json', {cache: 'no-store'})).json();
        if (!config.projectId || !config.apiKey) { el('access').hidden = true; el('home').hidden = false; return; }
        document.querySelector('#access .eyebrow').textContent = 'Mi portal';
        document.querySelector('#access h1').textContent = 'Entrá a tu portal';
        document.querySelector('#access p.muted').textContent = 'Con el correo y la contraseña que te pasó el estudio ves tus playlists para escuchar y comentar y tus presupuestos para aceptar.';
        try { account = JSON.parse(store.get(sessionKey(), sessionStorage) || 'null'); } catch { account = null; }
        if (account) { el('access').hidden = true; await load(); revealAccessIfEmpty(); }
    } catch (error) { showError(error.message); el('home').hidden = false; }
})();
else (async () => {
    try {
        config = await (await fetch('/config.json', {cache: 'no-store'})).json();
        if (!config.projectId || !config.apiKey) throw Error('Tu productor todavía no configuró este portal.');
        if (!/^[a-f0-9]{32}$/.test(portalId || '')) throw Error('Abrí el enlace completo de la playlist que te compartió tu productor.');
        if (BUDGET_MODE) { document.querySelector('#access .eyebrow').textContent = 'Presupuesto para revisar'; document.querySelector('#access h1').textContent = 'Tu presupuesto'; document.querySelector('#access p.muted').textContent = 'Entrá con el correo y la contraseña que te pasó tu productor para ver el presupuesto, descargarlo y responder.'; }
        try { account = JSON.parse(store.get(sessionKey(), sessionStorage) || 'null'); } catch { account = null; }
        if (account) { el('access').hidden = true; showHomeLink(); await load(); revealAccessIfEmpty(); }
        // Revisa novedades cada minuto sin interrumpir lo que estás escribiendo.
        if (!BUDGET_MODE) setInterval(() => { if (account && !el('text').value.trim()) load(); }, 60000);
    } catch (error) { showError(error.message); el('login').disabled = true; }
})();

// ── Formulario de datos del artista (/f/<id>) ──
// Sin cuenta: el enlace es privado y vence. Se puede enviar una sola vez; después nadie puede volver a leerlo
// con el enlace. El borrador queda solo en este dispositivo hasta enviarlo.
const FORM_LISTS = {
    provincia: ['Buenos Aires', 'Ciudad Autónoma de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy',
        'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero',
        'Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'Tucumán'],
    pais: ['Argentina', 'Uruguay', 'Chile', 'Paraguay', 'Bolivia', 'Brasil', 'Perú', 'Ecuador', 'Colombia', 'Venezuela', 'México', 'Cuba', 'Puerto Rico',
        'República Dominicana', 'Costa Rica', 'Panamá', 'España', 'Italia', 'Portugal', 'Francia', 'Alemania', 'Reino Unido', 'Estados Unidos', 'Canadá'],
    genero: ['Rock', 'Rock nacional', 'Pop', 'Pop alternativo', 'Pop latino', 'Indie', 'Alternativo', 'Folklore', 'Tango', 'Cumbia', 'Cuarteto', 'Chamamé', 'Folk',
        'Cantautor', 'Trap', 'Hip hop', 'R&B', 'Reggaetón', 'Urbano latino', 'Electrónica', 'House', 'Techno', 'Jazz', 'Blues', 'Funk', 'Soul', 'Metal', 'Punk',
        'Reggae', 'Ska', 'Bossa nova', 'Candombe', 'Murga', 'Salsa', 'Balada', 'Música clásica', 'Infantil', 'Música cristiana'],
    localidad: ['Ciudad de Buenos Aires', 'La Plata', 'Mar del Plata', 'Bahía Blanca', 'Quilmes', 'Lanús', 'Lomas de Zamora', 'Avellaneda', 'Morón', 'San Isidro',
        'Tigre', 'Pilar', 'Tandil', 'Olavarría', 'Junín', 'Necochea', 'Córdoba', 'Río Cuarto', 'Villa María', 'Villa Carlos Paz', 'Rosario', 'Santa Fe', 'Rafaela',
        'Venado Tuerto', 'Mendoza', 'San Rafael', 'Godoy Cruz', 'San Juan', 'San Luis', 'Villa Mercedes', 'Neuquén', 'San Martín de los Andes', 'Cipolletti',
        'General Roca', 'Bariloche', 'Viedma', 'Santa Rosa', 'General Pico', 'Rawson', 'Trelew', 'Puerto Madryn', 'Comodoro Rivadavia', 'Esquel', 'Río Gallegos',
        'El Calafate', 'Ushuaia', 'Río Grande', 'Salta', 'San Salvador de Jujuy', 'San Miguel de Tucumán', 'Santiago del Estero', 'San Fernando del Valle de Catamarca',
        'La Rioja', 'Resistencia', 'Formosa', 'Corrientes', 'Posadas', 'Oberá', 'Paraná', 'Concordia', 'Gualeguaychú', 'Concepción del Uruguay', 'Montevideo'],
    instrumento: ['Voz', 'Coros', 'Guitarra', 'Guitarra eléctrica', 'Guitarra acústica', 'Guitarra criolla', 'Bajo', 'Contrabajo', 'Batería', 'Percusión', 'Piano',
        'Teclados', 'Sintetizador', 'Violín', 'Violonchelo', 'Saxo', 'Trompeta', 'Trombón', 'Flauta', 'Bandoneón', 'Acordeón', 'Charango', 'Bombo legüero',
        'Ukelele', 'Armónica', 'Programación', 'DJ'],
};
// Las abreviaturas más comunes se corrigen solas al salir del campo, igual que en AudioTaller.
const FORM_ALIAS = {
    provincia: {'caba': 'Ciudad Autónoma de Buenos Aires', 'capital federal': 'Ciudad Autónoma de Buenos Aires', 'bs as': 'Buenos Aires', 'pba': 'Buenos Aires',
        'tierra del fuego': 'Tierra del Fuego, Antártida e Islas del Atlántico Sur'},
    pais: {'arg': 'Argentina', 'eeuu': 'Estados Unidos', 'ee uu': 'Estados Unidos', 'usa': 'Estados Unidos', 'uk': 'Reino Unido', 'espana': 'España', 'peru': 'Perú'},
    genero: {'hiphop': 'Hip hop', 'hip hop': 'Hip hop', 'rap': 'Hip hop', 'rnb': 'R&B', 'reggaeton': 'Reggaetón', 'electronica': 'Electrónica', 'folclore': 'Folklore'},
    localidad: {'caba': 'Ciudad de Buenos Aires', 'capital': 'Ciudad de Buenos Aires', 'mdq': 'Mar del Plata', 'mdp': 'Mar del Plata', 'tucuman': 'San Miguel de Tucumán', 'jujuy': 'San Salvador de Jujuy'},
    instrumento: {'bateria': 'Batería', 'drums': 'Batería', 'bass': 'Bajo', 'keys': 'Teclados', 'synth': 'Sintetizador', 'cello': 'Violonchelo', 'canto': 'Voz'},
};
const formKey = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();
function formNormalize(list, value, multi) {
    const one = v => {
        const text = String(v || '').replace(/\s+/g, ' ').trim(); if (!text) return '';
        const key = formKey(text);
        return FORM_LISTS[list].find(x => formKey(x) === key) || FORM_ALIAS[list]?.[key] || (text === text.toLowerCase() ? text[0].toUpperCase() + text.slice(1) : text);
    };
    return multi ? String(value || '').split(/[,;/]+/).map(one).filter(Boolean).join(', ') : one(value);
}
const FORM_TYPES = ['Solista', 'Banda', 'Dúo', 'Agrupación / colectivo', 'Ensamble / orquesta', 'Proyecto o alias'];
const FORM_ROLES = ['Intérprete', 'Autor/a de letra', 'Autor/a de música', 'Producción / arreglos'];
const FORM_PLATFORMS = [['spotify', 'Spotify (enlace del perfil)'], ['apple', 'Apple Music'], ['youtube', 'YouTube (canal)'], ['instagram', 'Instagram'],
    ['tiktok', 'TikTok'], ['bandcamp', 'Bandcamp'], ['soundcloud', 'SoundCloud'], ['web', 'Sitio web']];
const formState = {doc: null, logo: '', sending: false, withProject: true, typed: ''};
const formDraftKey = () => 'audiotaller-form-' + portalId;

function formDocUrl() {
    return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents/forms/' + portalId;
}
function formField(label, input, wide) {
    const box = node('label', 'f-field' + (wide ? ' wide' : '')); box.append(node('span', '', label), input); return box;
}
// Sugerencias propias (no datalist): se ven igual en cualquier celular, también en iPhone.
function formSuggest(input, list, multi) {
    input.dataset.list = list; if (multi) input.dataset.multi = '1';
    const box = node('div', 'f-suggest'); box.hidden = true; box.setAttribute('role', 'listbox');
    const show = () => {
        const parts = input.value.split(','), last = multi ? parts.pop().trim() : input.value.trim(), key = formKey(last);
        const matches = FORM_LISTS[list].filter(v => !key || formKey(v).includes(key)).slice(0, 8);
        box.replaceChildren(...matches.map(v => {
            const option = node('button', '', v); option.type = 'button'; option.setAttribute('role', 'option');
            option.onmousedown = event => event.preventDefault();   // que no se pierda el foco antes del clic
            option.onclick = () => { input.value = multi ? [...parts.map(p => p.trim()).filter(Boolean), v].join(', ') : v; box.hidden = true; input.dispatchEvent(new Event('input', {bubbles: true})); input.focus(); };
            return option;
        }));
        box.hidden = !matches.length || (matches.length === 1 && formKey(matches[0]) === key);
    };
    input.addEventListener('focus', show); input.addEventListener('input', show);
    input.addEventListener('blur', () => { setTimeout(() => { box.hidden = true; }, 150); const v = formNormalize(list, input.value, multi); if (v !== input.value) { input.value = v; saveFormDraft(); } });
    input.addEventListener('keydown', event => { if (event.key === 'Escape') box.hidden = true; });
    return box;
}
function formInput(name, placeholder, list, type, multi) {
    const input = node('input'); input.name = name; input.placeholder = placeholder || ''; input.autocomplete = 'off';
    if (type) input.type = type;
    input.maxLength = 200;
    if (!list) return input;
    const wrap = node('div', 'f-combo'); wrap.append(input, formSuggest(input, list, multi)); wrap.input = input;
    return wrap;
}
function formSelect(name, options, empty) {
    const select = node('select'); select.name = name;
    if (empty) select.append(new Option(empty, ''));
    options.forEach(o => select.append(new Option(o, o)));
    return select;
}
async function formImage(file, size) {
    if (!file || !/^image\/(png|jpeg)$/.test(file.type)) throw Error('Elegí una imagen JPG o PNG.');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(Error('No se pudo leer la imagen.')); i.src = url; });
        const k = Math.min(1, size / Math.max(img.width, img.height)), canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.82);
    } finally { URL.revokeObjectURL(url); }
}
// Control de foto: muestra la elegida y guarda el JPEG achicado en el elemento.
function formPhoto(label, value, size, onChange) {
    const box = node('div', 'f-photo-field'), preview = node('img', 'f-photo'), file = node('input');
    preview.alt = label; preview.hidden = !value; if (value) preview.src = value;
    file.type = 'file'; file.accept = 'image/jpeg,image/png';
    file.onchange = () => formImage(file.files[0], size).then(data => { preview.src = data; preview.hidden = false; onChange(data); saveFormDraft(); }).catch(error => showError(error.message));
    box.append(formField(label, file), preview);
    return box;
}
function formPerson(person = {}, solo = false) {
    const card = node('fieldset', 'f-person');
    card.photo = person.foto || '';
    if (!solo) card.append(node('legend', '', 'Persona'));
    card.append(formPhoto('Tu foto (JPG o PNG)', card.photo, 600, data => { card.photo = data; }));
    const grid = node('div', 'f-grid');
    grid.append(formField('Nombre artístico *', formInput('nombre', 'Como figura en los créditos')),
        formField('Nombre y apellido legal', formInput('nombre_legal', 'Para registros y SADAIC')),
        formField('CUIT / CUIL', formInput('cuit', 'Solo números')), formField('Nacionalidad', formInput('nacionalidad', 'Argentina', 'pais')),
        formField('Mail', formInput('email', '', '', 'email')), formField('Teléfono / WhatsApp', formInput('telefono', '+54 9 …', '', 'tel')),
        formField('Instrumentos', formInput('instrumentos', 'Voz, guitarra criolla', 'instrumento', '', true)));
    const roles = node('div', 'f-roles'); roles.append(node('span', 'f-label', 'Roles'));
    FORM_ROLES.forEach(role => { const l = node('label', 'f-check'); const c = node('input'); c.type = 'checkbox'; c.value = role; c.dataset.role = '1'; l.append(c, document.createTextNode(' ' + role)); roles.append(l); });
    const rights = node('div', 'f-grid');
    rights.append(formField('¿Socia/o de SADAIC?', formSelect('sadaic_estado', ['Sí', 'No', 'En trámite', 'No sé'], 'Elegir…')), formField('N.º de socio SADAIC', formInput('sadaic', '')),
        formField('Código IPI (autor)', formInput('ipi', '9 a 11 dígitos')), formField('¿Asociada/o a AADI?', formSelect('aadi_estado', ['Sí', 'No', 'En trámite', 'No sé'], 'Elegir…')),
        formField('N.º AADI', formInput('aadi', '')), formField('N.º CAPIF (si tiene)', formInput('capif', '')));
    card.append(grid, roles, node('p', 'fine', 'SADAIC e IPI solo si escribe letra o música; AADI si toca o canta. «No sé» está bien: se completa después.'), rights);
    if (!solo) { const remove = node('button', 'link', 'Quitar persona'); remove.type = 'button'; remove.onclick = () => { card.remove(); saveFormDraft(); }; card.append(remove); }
    for (const [key, value] of Object.entries(person)) {
        if (key === 'roles') card.querySelectorAll('[data-role]').forEach(c => { c.checked = (value || []).includes(c.value); });
        else if (key !== 'foto') { const input = card.querySelector('[name="' + key + '"]'); if (input) input.value = value || ''; }
    }
    return card;
}
// Campo del proyecto (no de una persona): las personas repiten nombres como «nombre» o «email».
function formTop(form, name) { return [...form.querySelectorAll('[name="' + name + '"]')].find(i => !i.closest('.f-person')); }
function readArtistForm() {
    const form = el('artistForm'), val = name => (formTop(form, name)?.value || '').trim();
    if (formState.typed) {
        // Formulario según el tipo: una persona con sus datos individuales, plataformas y contacto del mánager.
        const card = form.querySelector('.f-person'), p = {roles: [...card.querySelectorAll('[data-role]:checked')].map(c => c.value), foto: card.photo || ''};
        card.querySelectorAll('input[name],select[name]').forEach(i => { p[i.name] = i.value.trim(); });
        const platforms = {};
        FORM_PLATFORMS.forEach(([key]) => { const v = val('plat_' + key); if (v) platforms[key] = v; });
        return {version: 3, modo: formState.typed, personas: p.nombre ? [p] : [], plataformas: platforms,
            primer_lanzamiento: !!form.querySelector('[name="primer_lanzamiento"]')?.checked,
            perfil: {genero: val('genero'), sello: val('sello'), bio: val('bio')}, ubicacion: {localidad: val('localidad'), provincia: val('provincia'), pais: val('pais')},
            manager: {nombre: val('manager_nombre'), telefono: val('manager_telefono'), email: val('manager_email')}};
    }
    const people = [...form.querySelectorAll('.f-person')].map(card => {
        const p = {roles: [...card.querySelectorAll('[data-role]:checked')].map(c => c.value), foto: card.photo || ''};
        card.querySelectorAll('input[name],select[name]').forEach(i => { p[i.name] = i.value.trim(); });
        return p;
    }).filter(p => p.nombre);
    const platforms = {};
    FORM_PLATFORMS.forEach(([key]) => { const v = val('plat_' + key); if (v) platforms[key] = v; });
    const project = formState.withProject ? {nombre: val('nombre'), tipo_proyecto: val('tipo_proyecto'), genero: val('genero'), localidad: val('localidad'),
        provincia: val('provincia'), pais: val('pais'), sello: val('sello'), bio: val('bio'), imagen: formState.logo} : null;
    const out = {version: 2, personas: people, plataformas: platforms, primer_lanzamiento: !!form.querySelector('[name="primer_lanzamiento"]').checked,
        contacto: {nombre: val('contacto_nombre'), whatsapp: val('contacto_whatsapp'), email: val('contacto_email')}};
    if (project) out.proyecto = project;
    else out.ubicacion = {localidad: val('localidad'), provincia: val('provincia'), pais: val('pais')};
    return out;
}
function saveFormDraft() {
    if (formState.sending || !el('artistForm')) return;
    try { store.set(formDraftKey(), JSON.stringify(readArtistForm())); }
    catch { /* sin espacio para las fotos en el borrador: se guardan al enviar */ }
}
function buildArtistForm(doc) {
    if (doc.modo === 'solista' || doc.modo === 'integrante') return buildTypedForm(doc);
    formState.withProject = doc.conProyecto !== false;
    const solo = !formState.withProject;
    const section = node('section', 'f-wrap');
    const head = node('div', 'f-head');
    head.append(node('p', 'eyebrow', 'Ficha del artista'), node('h1', '', doc.artistName ? 'Datos de ' + doc.artistName : 'Tus datos de artista'),
        node('p', 'muted', (doc.producerName || 'Tu productor') + ' te pide estos datos para tus créditos, registros (SADAIC, AADI) y lanzamientos. '
            + (doc.precarga ? 'Ya están cargados los que tiene: revisalos y completá o corregí lo que haga falta. ' : 'Completá lo que sepas: lo que falte se puede ver después. ')
            + 'El enlace vence el ' + new Date(doc.expiresAt).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'}) + '.'));
    const form = node('form', 'f-form'); form.id = 'artistForm'; form.noValidate = true;
    let n = 0; const legend = text => (++n) + ' · ' + text;
    // Proyecto (opcional: el productor puede pedir solo los datos de un músico)
    const project = node('fieldset', 'f-card');
    if (formState.withProject) {
        project.append(node('legend', '', legend('Proyecto artístico')));
        const pg = node('div', 'f-grid');
        const nameInput = formInput('nombre', 'Luna Austral'); nameInput.value = doc.artistName || '';
        const bio = node('textarea'); bio.name = 'bio'; bio.rows = 3; bio.maxLength = 2000; bio.placeholder = 'Dos o tres líneas sobre el proyecto';
        const country = formInput('pais', 'Argentina', 'pais'); country.input.value = 'Argentina';
        pg.append(formField('Nombre del proyecto *', nameInput, true), formField('Tipo de proyecto', formSelect('tipo_proyecto', FORM_TYPES)),
            formField('Género principal', formInput('genero', 'Elegí o escribí', 'genero')), formField('País de residencia', country),
            formField('Provincia', formInput('provincia', 'Buenos Aires', 'provincia')), formField('Localidad', formInput('localidad', 'Mar del Plata', 'localidad')), formField('Sello (si tiene)', formInput('sello', 'Independiente')),
            formField('Biografía corta', bio, true));
        project.append(pg, formPhoto('Logo o foto del proyecto (opcional)', '', 700, data => { formState.logo = data; }));
    }
    // Personas
    const people = node('fieldset', 'f-card'); people.append(node('legend', '', legend(solo ? 'Tus datos' : 'Integrantes y autores')));
    const list = node('div', 'f-people'); list.id = 'formPeople';
    people.append(node('p', 'muted', solo ? 'Tus datos como músico/a. No se piden datos bancarios.' : 'Cargá a cada persona una vez: integrantes, quienes escriben letra o música y quien produce. No se piden datos bancarios.'), list);
    if (solo) {
        const where = node('div', 'f-grid'); const country = formInput('pais', 'Argentina', 'pais'); country.input.value = 'Argentina';
        where.append(formField('País de residencia', country), formField('Provincia', formInput('provincia', 'Buenos Aires', 'provincia')), formField('Localidad', formInput('localidad', 'Mar del Plata', 'localidad')));
        people.append(where);
    } else { const add = node('button', 'ghost', '+ Agregar persona'); add.type = 'button'; add.onclick = () => { list.append(formPerson()); }; people.append(add); }
    // Plataformas
    const plat = node('fieldset', 'f-card'); plat.append(node('legend', '', legend('Plataformas')));
    const platGrid = node('div', 'f-grid');
    FORM_PLATFORMS.forEach(([key, label]) => platGrid.append(formField(label, formInput('plat_' + key, 'https://…'))));
    const first = node('label', 'f-check'); const firstBox = node('input'); firstBox.type = 'checkbox'; firstBox.name = 'primer_lanzamiento';
    first.append(firstBox, document.createTextNode(' Es mi primer lanzamiento: todavía no tengo perfiles'));
    plat.append(platGrid, first);
    // Contacto
    const contact = node('fieldset', 'f-card'); contact.append(node('legend', '', legend('Contacto')));
    const cg = node('div', 'f-grid');
    cg.append(formField('Persona de contacto', formInput('contacto_nombre', solo ? 'Vos o quien te representa' : 'Manager o integrante')), formField('WhatsApp', formInput('contacto_whatsapp', '+54 9 …', '', 'tel')),
        formField('Mail', formInput('contacto_email', '', '', 'email')));
    contact.append(cg);
    const send = node('button', 'primary', 'Enviar mis datos'); send.id = 'formSend';
    const status = node('p', 'muted'); status.id = 'formStatus'; status.setAttribute('role', 'status');
    form.append(...(formState.withProject ? [project] : []), people, plat, contact,
        node('p', 'fine', 'Tus datos llegan solo a ' + (doc.producerName || 'tu productor') + ' y se pueden enviar una vez. Si después hace falta corregir algo, te puede mandar un enlace nuevo.'),
        send, status);
    section.append(head, form);
    // Borrador de este dispositivo (gana) o datos precargados por el productor
    let saved = null; try { saved = JSON.parse(store.get(formDraftKey()) || 'null'); } catch { saved = null; }
    if (!saved && doc.precarga) { try { saved = JSON.parse(doc.precarga); } catch { saved = null; } }
    const persons = saved?.personas?.length ? (solo ? saved.personas.slice(0, 1) : saved.personas) : [{nombre: solo ? doc.artistName || '' : '', roles: ['Intérprete']}];
    persons.forEach(p => list.append(formPerson(p, solo)));
    if (saved) {
        const p = {...(saved.proyecto || {}), ...(saved.ubicacion || {})};
        for (const [k, v] of Object.entries(p)) { const i = formTop(form, k); if (i && k !== 'imagen' && v) i.value = v; }
        if (saved.proyecto?.imagen) formState.logo = saved.proyecto.imagen;
        for (const [k, v] of Object.entries(saved.plataformas || {})) { const i = form.querySelector('[name="plat_' + k + '"]'); if (i) i.value = v; }
        for (const [k, v] of Object.entries(saved.contacto || {})) { const i = form.querySelector('[name="contacto_' + k + '"]'); if (i) i.value = v; }
        firstBox.checked = !!saved.primer_lanzamiento;
    }
    form.addEventListener('input', saveFormDraft); form.addEventListener('change', saveFormDraft);
    form.onsubmit = event => { event.preventDefault(); submitArtistForm().catch(error => { formState.sending = false; send.disabled = false; status.textContent = ''; showError(error.message); }); };
    return section;
}
async function submitArtistForm() {
    // Normaliza lo que haya quedado escrito sin salir del campo.
    el('artistForm').querySelectorAll('input[data-list]').forEach(i => { i.value = formNormalize(i.dataset.list, i.value, i.dataset.multi); });
    const data = readArtistForm();
    if (formState.withProject && !data.proyecto.nombre) throw Error('Escribí el nombre del proyecto.');
    if (!data.personas.length) throw Error(formState.withProject ? 'Cargá al menos una persona (nombre artístico).' : 'Escribí tu nombre artístico.');
    const text = JSON.stringify(data);
    if (text.length > 680000) throw Error('Las fotos son muy pesadas. Elegí otras más chicas o sacá alguna.');
    formState.sending = true; el('formSend').disabled = true; el('formStatus').textContent = 'Enviando…'; showError('');
    const name = 'projects/' + config.projectId + '/databases/(default)/documents/forms/' + portalId;
    const response = await fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents:commit?key=' + encodeURIComponent(config.apiKey),
        {method: 'POST', headers: {'Content-Type': 'application/json'},
         body: JSON.stringify({writes: [{update: {name, fields: {respuesta: {stringValue: text}, estado: {stringValue: 'enviado'}}},
             updateMask: {fieldPaths: ['respuesta', 'estado']}, currentDocument: {exists: true},
             updateTransforms: [{fieldPath: 'enviadoEn', setToServerValue: 'REQUEST_TIME'}]}]})});
    if (!response.ok) throw Error('No se pudo enviar: el enlace puede haber vencido o ya se usó. Tus datos quedan en este dispositivo; avisale a tu productor.');
    store.del(formDraftKey());
    const done = node('section', 'f-wrap f-done');
    done.append(node('p', 'eyebrow', 'Listo'), node('h1', '', '¡Gracias! Tus datos se enviaron.'),
        node('p', 'muted', (formState.doc.producerName || 'Tu productor') + ' los revisa e importa en AudioTaller. Ya podés cerrar esta página.'));
    el('artistFormRoot').replaceChildren(done);
}
async function startArtistForm() {
    el('access').hidden = true; el('app').hidden = true;
    const root = node('main', 'f-root'); root.id = 'artistFormRoot';
    document.body.insertBefore(root, el('audio'));
    document.title = 'Datos del artista · AudioTaller';
    document.querySelector('.brand b').textContent = 'Ficha del artista';
    try {
        config = await (await fetch('/config.json', {cache: 'no-store'})).json();
        if (!config.projectId || !config.apiKey) throw Error('Tu productor todavía no configuró este portal.');
        if (!/^[a-f0-9]{32}$/.test(portalId || '')) throw Error('Abrí el enlace completo que te compartió tu productor.');
        const response = await fetch(formDocUrl() + '?key=' + encodeURIComponent(config.apiKey), {cache: 'no-store'});
        if (!response.ok) throw Error('Este formulario ya se envió o venció. Si necesitás corregir algo, pedile a tu productor un enlace nuevo.');
        formState.doc = plain(await response.json());
        if (/^#[a-f0-9]{6}$/i.test(formState.doc.color || '')) document.documentElement.style.setProperty('--accent', formState.doc.color);
        el('sharedBy').textContent = '· pedido por ' + (formState.doc.producerName || 'tu productor') + ' · AudioTaller';
        root.append(buildArtistForm(formState.doc));
    } catch (error) { showError(error.message); }
}

// ── Formulario según el tipo de artista (solista o cada integrante de una banda, dúo, agrupación…) ──
// El tipo y el nombre del proyecto los fija el productor: se muestran pero no se cambian.
function buildTypedForm(doc) {
    formState.typed = doc.modo; formState.withProject = false;
    const solo = doc.modo === 'solista';
    const section = node('section', 'f-wrap'), head = node('div', 'f-head');
    head.append(node('p', 'eyebrow', 'Ficha del artista'), node('h1', '', solo ? 'Tus datos de artista' : (doc.integrante ? 'Datos de ' + doc.integrante : 'Tus datos de integrante')),
        node('p', 'muted', (doc.producerName || 'Tu productor') + ' te pide estos datos para tus créditos, registros (SADAIC, AADI, CAPIF) y lanzamientos. Completá lo que sepas. '
            + 'El enlace vence el ' + new Date(doc.expiresAt).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'}) + '.'));
    const fixed = node('div', 'f-fixed');
    fixed.append(node('span', '', 'Proyecto: '), node('b', '', doc.proyectoNombre || doc.artistName || ''), node('span', '', ' · Tipo: '), node('b', '', doc.tipoRegistro || (solo ? 'Solista' : 'Banda')));
    head.append(fixed, node('p', 'fine', 'El nombre y el tipo del proyecto los cargó tu productor.'));
    const form = node('form', 'f-form'); form.id = 'artistForm'; form.noValidate = true;
    let n = 0; const legend = text => (++n) + ' · ' + text;
    // 1. Datos individuales
    const people = node('fieldset', 'f-card'); people.append(node('legend', '', legend('Tus datos')));
    const list = node('div', 'f-people'); list.id = 'formPeople';
    const extra = node('div', 'f-grid'); const country = formInput('pais', 'Argentina', 'pais'); country.input.value = 'Argentina';
    const bio = node('textarea'); bio.name = 'bio'; bio.rows = 3; bio.maxLength = 2000; bio.placeholder = 'Dos o tres líneas sobre vos';
    extra.append(formField('Género principal', formInput('genero', 'Elegí o escribí', 'genero')), formField('País de residencia', country),
        formField('Provincia', formInput('provincia', 'Buenos Aires', 'provincia')), formField('Localidad', formInput('localidad', 'Mar del Plata', 'localidad')), formField('Sello (si tiene)', formInput('sello', 'Independiente')),
        formField('Biografía', bio, true));
    people.append(node('p', 'muted', 'Tu foto, tus datos y tus instrumentos (todos los que tocás). No se piden datos bancarios.'), list, extra);
    // 2. Plataformas: vienen cargadas si el productor o otro integrante ya las pusieron.
    const plat = node('fieldset', 'f-card'); plat.append(node('legend', '', legend(solo ? 'Plataformas' : 'Plataformas del proyecto')));
    const platGrid = node('div', 'f-grid');
    FORM_PLATFORMS.forEach(([key, label]) => platGrid.append(formField(label, formInput('plat_' + key, 'https://…'))));
    const first = node('label', 'f-check'); const firstBox = node('input'); firstBox.type = 'checkbox'; firstBox.name = 'primer_lanzamiento';
    first.append(firstBox, document.createTextNode(' Es el primer lanzamiento: todavía no hay perfiles'));
    plat.append(solo ? node('span') : node('p', 'muted', 'Si otro integrante ya las cargó, aparecen completas: revisalas.'), platGrid, first);
    // 3. Contacto del mánager
    const contact = node('fieldset', 'f-card'); contact.append(node('legend', '', legend('Contacto del mánager (si tiene)')));
    const cg = node('div', 'f-grid');
    cg.append(formField('Nombre y apellido', formInput('manager_nombre', '')), formField('Teléfono', formInput('manager_telefono', '+54 9 …', '', 'tel')), formField('Mail', formInput('manager_email', '', '', 'email')));
    contact.append(cg);
    const send = node('button', 'primary', 'Enviar mis datos'); send.id = 'formSend';
    const status = node('p', 'muted'); status.id = 'formStatus'; status.setAttribute('role', 'status');
    form.append(people, plat, contact, node('p', 'fine', 'Tus datos llegan solo a ' + (doc.producerName || 'tu productor') + ' y se pueden enviar una vez.'), send, status);
    section.append(head, form);
    let saved = null; try { saved = JSON.parse(store.get(formDraftKey()) || 'null'); } catch { saved = null; }
    if (saved?.version !== 3) saved = null;
    const person = saved?.personas?.[0] || {nombre: solo ? (doc.proyectoNombre || doc.artistName || '') : (doc.integrante || ''), email: doc.integranteEmail || '', roles: ['Intérprete']};
    list.append(formPerson(person, true));
    let known = {}; try { known = JSON.parse(doc.plataformas || '{}'); } catch { known = {}; }
    const platforms = {...known, ...(saved?.plataformas || {})};
    for (const [k, v] of Object.entries(platforms)) { const i = form.querySelector('[name="plat_' + k + '"]'); if (i && v) i.value = v; }
    if (saved) {
        for (const [k, v] of Object.entries({...(saved.perfil || {}), ...(saved.ubicacion || {})})) { const i = formTop(form, k); if (i && v) i.value = v; }
        for (const [k, v] of Object.entries(saved.manager || {})) { const i = form.querySelector('[name="manager_' + k + '"]'); if (i) i.value = v; }
        firstBox.checked = !!saved.primer_lanzamiento;
    }
    form.addEventListener('input', saveFormDraft); form.addEventListener('change', saveFormDraft);
    form.onsubmit = event => { event.preventDefault(); submitArtistForm().catch(error => { formState.sending = false; send.disabled = false; status.textContent = ''; showError(error.message); }); };
    return section;
}

// ── Presupuesto (/b/<id>) ──
// Cada integrante responde por su cuenta. La respuesta queda guardada con la versión del presupuesto y la hora.
const budgetMoney = (v, cur) => (Number(v) || 0).toLocaleString('es-AR', {maximumFractionDigits: 2}).replace(/\./g, '\u202f') + '\u00a0' + cur;
async function loadBudget() {
    const response = await firestore('budgets/' + portalId);
    if (!response.ok) throw Error('Este presupuesto fue retirado o no corresponde a tu cuenta. Consultá a tu productor.');
    const doc = plain(await response.json());
    if (doc.revoked) throw Error('Este presupuesto fue retirado por tu productor.');
    const b = JSON.parse(doc.data || '{}');
    const mine = await firestore('budgets/' + portalId + '/respuestas/' + account.uid).then(r => r.ok ? r.json() : null).catch(() => null);
    const answer = mine ? plain(mine) : null;
    if (/^#[a-f0-9]{6}$/i.test(doc.color || '')) document.documentElement.style.setProperty('--accent', doc.color);
    el('access').hidden = true; el('logout').hidden = false; el('who').textContent = account.email || '';
    el('sharedBy').textContent = '· enviado por ' + (doc.producerName || 'tu productor') + ' · AudioTaller';
    document.title = (b.titulo || 'Presupuesto') + ' · Portal';
    let root = el('budgetRoot');
    if (!root) { root = node('main', 'f-root budget-root'); root.id = 'budgetRoot'; document.body.insertBefore(root, el('audio')); }
    const cur = b.moneda || 'USD', current = answer && Number(answer.revision) === Number(doc.revision);
    const label = {aceptado: '✓ Lo aceptaste', rechazado: 'Lo rechazaste', ajuste: 'Pediste un ajuste'};
    const wrap = node('section', 'f-wrap budget-sheet');
    const head = node('div', 'f-head');
    head.append(node('p', 'eyebrow', 'Presupuesto' + (b.numero ? ' N.° ' + b.numero : '') + (Number(doc.revision) > 1 ? ' · versión ' + doc.revision : '')),
        node('h1', '', b.titulo || 'Presupuesto'), node('p', 'muted', [b.alcance, b.productor ? 'de ' + b.productor : ''].filter(Boolean).join(' · ')));
    wrap.append(head);
    for (const block of b.bloques || []) {
        const card = node('div', 'f-card budget-block');
        card.append(node('div', 'budget-row budget-title', ''));
        card.firstChild.append(node('b', '', block.titulo), node('b', 'mono', budgetMoney(block.total, cur)));
        for (const it of block.items || []) {
            const row = node('div', 'budget-row');
            row.append(node('span', '', it.concepto + ' · ' + String(it.cantidad).replace('.', ',') + ' ' + it.unidad + (it.factor > 1 ? ' × ' + it.factor + ' canciones' : '')), node('span', 'mono', budgetMoney(it.total, cur)));
            card.append(row);
        }
        wrap.append(card);
    }
    const totals = node('div', 'f-card budget-totals');
    const line = (a, v, strong) => { const r = node('div', 'budget-row' + (strong ? ' budget-total' : '')); r.append(node(strong ? 'b' : 'span', '', a), node(strong ? 'b' : 'span', 'mono', budgetMoney(v, cur))); totals.append(r); };
    line('Subtotal', b.subtotal);
    if (b.descuento) line('Descuento ' + b.descuento_pct + ' %', -b.descuento);
    if (b.impuesto) line(b.impuesto_nombre + ' ' + b.impuesto_pct + ' %', b.impuesto);
    line('Total', b.total, true);
    if (b.adelanto) line('Adelanto para reservar (' + b.adelanto_pct + ' %)', b.adelanto);
    totals.append(node('p', 'fine', 'Forma de pago: ' + (b.moneda_pago === 'USD' ? 'dólares estadounidenses (USD)' : 'pesos argentinos (ARS)') + (b.moneda_pago !== cur ? ', según la cotización BNA al día de la fecha del pago.' : '.')
        + (b.validez ? ' Válido por ' + b.validez + ' días desde su emisión.' : '')));
    wrap.append(totals);
    if (b.plan) { const p = node('div', 'f-card'); p.append(node('b', '', 'Plan de trabajo'), node('p', 'budget-text', b.plan)); wrap.append(p); }
    if (b.notas) { const p = node('div', 'f-card'); p.append(node('b', '', 'Notas'), node('p', 'budget-text', b.notas)); wrap.append(p); }
    // Respuesta
    const respond = node('div', 'f-card budget-answer no-print');
    const accepted = current && answer.decision === 'aceptado';
    if (accepted) respond.classList.add('budget-locked');
    respond.append(node('b', '', current ? label[answer.decision] + ' el ' + new Date(answer.createdAt).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'}) + '.' : '¿Qué hacemos con este presupuesto?'));
    if (current && answer.comentario) respond.append(node('p', 'muted', '«' + answer.comentario + '»'));
    const comment = node('textarea'); comment.rows = 3; comment.maxLength = 2000; comment.placeholder = 'Comentario (obligatorio si pedís un ajuste: qué querés cambiar)';
    const actions = node('div', 'row');
    const send = async decision => {
        if (decision === 'ajuste' && !comment.value.trim()) return showError('Contá qué ajuste querés pedir.');
        showError('');
        const name = 'projects/' + config.projectId + '/databases/(default)/documents/budgets/' + portalId + '/respuestas/' + account.uid;
        await refreshAccount();
        const result = await fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents:commit',
            {method: 'POST', headers: {Authorization: 'Bearer ' + account.idToken, 'Content-Type': 'application/json'},
             body: JSON.stringify({writes: [{update: {name, fields: {decision: {stringValue: decision}, comentario: {stringValue: comment.value.trim()}, revision: {integerValue: String(doc.revision)}, email: {stringValue: account.email || ''}}},
                 updateTransforms: [{fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'}]}]})});
        if (!result.ok) return showError('No se pudo guardar tu respuesta. Volvé a intentar o avisale a tu productor.');
        await loadBudget();
    };
    const mk = (text, decision, cls) => { const button = node('button', cls, text); button.type = 'button'; button.onclick = () => send(decision).catch(error => showError(error.message)); return button; };
    const print = node('button', 'ghost', 'Descargar / imprimir (PDF)'); print.type = 'button'; print.onclick = () => window.print();
    actions.append(mk(current && answer.decision === 'aceptado' ? 'Aceptado ✓' : 'Aceptar presupuesto', 'aceptado', 'primary'), mk('Pedir un ajuste', 'ajuste', 'ghost'), mk('Rechazar', 'rechazado', 'ghost'), print);
    if (accepted) {
        // Aceptado: queda cerrado. Si hace falta un cambio, el estudio manda una versión nueva.
        const only = node('div', 'row'); only.append(print);
        respond.append(only, node('p', 'fine', 'Este presupuesto quedó aceptado y cerrado. Si necesitás un cambio, hablalo con el estudio: te van a mandar una versión nueva para aceptar.'));
    } else {
        respond.append(comment, actions, node('p', 'fine', 'Tu respuesta queda registrada con tu correo, la fecha y la versión del presupuesto. Si aceptás, queda cerrado; si pedís un ajuste, el estudio te manda una versión nueva.'));
    }
    wrap.append(respond);
    root.replaceChildren(wrap);
}

// ── Mi portal (portada con sesión): todo lo que el estudio compartió con esta cuenta ──
async function loadHome() {
    const response = await firestore('accesos/' + account.uid);
    const doc = response.ok ? plain(await response.json()) : {};
    let items = [];
    try { items = JSON.parse(doc.items || '[]'); } catch { items = []; }
    el('access').hidden = true; el('home').hidden = true; el('logout').hidden = false; el('who').textContent = account.email || '';
    let root = el('homeRoot');
    if (!root) { root = node('main', 'f-root'); root.id = 'homeRoot'; document.body.insertBefore(root, el('audio')); }
    const wrap = node('section', 'f-wrap');
    const head = node('div', 'f-head');
    head.append(node('p', 'eyebrow', 'Mi portal'), node('h1', '', 'Hola' + (account.email ? ', ' + account.email.split('@')[0] : '')),
        node('p', 'muted', 'Esto es lo que el estudio compartió con vos. Entrá a cada uno con este mismo usuario.'));
    wrap.append(head);
    const group = (title, kind, empty, action) => {
        const card = node('div', 'f-card');
        card.append(node('b', '', title));
        const list = items.filter(x => x.tipo === kind).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
        if (!list.length) card.append(node('p', 'muted', empty));
        for (const x of list) {
            const row = node('div', 'budget-row');
            const link = node('a', '', x.titulo || title);
            // Solo enlaces de este mismo portal (/p/ o /b/ seguidos del identificador).
            const path = String(x.url || '').replace(/^https:\/\/[^/]+/, '');
            if (/^\/[pb]\/[a-f0-9]{32}$/.test(path)) link.href = path;
            row.append(link, node('span', 'muted', action));
            card.append(row);
        }
        return card;
    };
    wrap.append(group('Presupuestos', 'presupuesto', 'No tenés presupuestos pendientes.', 'ver, descargar y responder'),
        group('Playlists', 'playlist', 'No tenés playlists compartidas por ahora.', 'escuchar y comentar'));
    root.replaceChildren(wrap);
}

// Bandas: todos los integrantes ven las devoluciones de todos, con el nombre de quién la dejó.
function bandMembers() {
    const raw = data?.memberEmails;
    const map = raw && raw.fields ? Object.fromEntries(Object.entries(raw.fields).map(([k, v]) => [k, Object.values(v)[0]])) : (raw || {});
    return Object.keys(map).length ? {...map, [data.artistUid]: data.artistEmail} : null;
}
function authorOf(n) {
    const members = bandMembers();
    if (!members) return '';
    if (n.artistUid === account?.uid) return 'Vos';
    return String(members[n.artistUid] || '').split('@')[0] || 'Integrante';
}
