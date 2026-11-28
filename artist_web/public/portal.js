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
function saveAccount(value) { account = value; store.set(sessionKey(), JSON.stringify(value), sessionStorage); }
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
    el('app').hidden = true; el('access').hidden = false; el('logout').hidden = true; el('who').textContent = ''; el('notice').hidden = true;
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

// ── Datos ──
async function firestore(path, options = {}) {
    await refreshAccount();
    return fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents/' + path,
        {...options, headers: {Authorization: 'Bearer ' + account.idToken, ...(options.headers || {})}, cache: 'no-store'});
}
async function load() {
    if (!account || sending) return;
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
        el('meta').textContent = [...albums, ...artists, items.length + (items.length === 1 ? ' audio' : ' audios'), 'disponible hasta el ' + until].join(' · ');
        el('expires').textContent = 'Este enlace vence el ' + until + '.';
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
    el('sideTitle').textContent = 'Tus devoluciones en «' + (item.titulo || item.nombre) + '»';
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
if (FORM_MODE) startArtistForm();
else (async () => {
    try {
        config = await (await fetch('/config.json', {cache: 'no-store'})).json();
        if (!config.projectId || !config.apiKey) throw Error('Tu productor todavía no configuró este portal.');
        if (!/^[a-f0-9]{32}$/.test(portalId || '')) throw Error('Abrí el enlace completo de la playlist que te compartió tu productor.');
        try { account = JSON.parse(store.get(sessionKey(), sessionStorage) || 'null'); } catch { account = null; }
        if (account) await load();
        // Revisa novedades cada minuto sin interrumpir lo que estás escribiendo.
        setInterval(() => { if (account && !el('text').value.trim()) load(); }, 60000);
    } catch (error) { showError(error.message); el('login').disabled = true; }
})();

// ── Formulario de datos del artista (/f/<id>) ──
// Sin cuenta: el enlace es privado y vence. Se puede enviar una sola vez; después nadie puede volver a leerlo
// con el enlace. El borrador queda solo en este dispositivo hasta enviarlo.
const FORM_LISTS = {
    provincia: ['Buenos Aires', 'Ciudad Autónoma de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy',
        'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero',
        'Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'Tucumán'],
    pais: ['Argentina', 'Uruguay', 'Chile', 'Paraguay', 'Bolivia', 'Brasil', 'Perú', 'Ecuador', 'Colombia', 'Venezuela', 'México', 'Cuba', 'España', 'Italia',
        'Estados Unidos', 'Reino Unido', 'Francia', 'Alemania', 'Portugal', 'Canadá'],
    genero: ['Rock', 'Rock nacional', 'Pop', 'Pop alternativo', 'Pop latino', 'Indie', 'Folklore', 'Tango', 'Cumbia', 'Cuarteto', 'Chamamé', 'Folk', 'Cantautor',
        'Trap', 'Hip hop', 'R&B', 'Reggaetón', 'Urbano latino', 'Electrónica', 'Jazz', 'Blues', 'Funk', 'Soul', 'Metal', 'Punk', 'Reggae', 'Ska', 'Música clásica'],
    instrumento: ['Voz', 'Coros', 'Guitarra eléctrica', 'Guitarra acústica', 'Guitarra criolla', 'Bajo', 'Batería', 'Percusión', 'Piano', 'Teclados',
        'Sintetizador', 'Violín', 'Violonchelo', 'Saxo', 'Trompeta', 'Flauta', 'Bandoneón', 'Charango', 'Programación'],
};
const FORM_TYPES = ['Solista', 'Banda', 'Dúo', 'Agrupación / colectivo', 'Ensamble / orquesta', 'Proyecto o alias'];
const FORM_ROLES = ['Intérprete', 'Autor/a de letra', 'Autor/a de música', 'Producción / arreglos'];
const FORM_PLATFORMS = [['spotify', 'Spotify (enlace del perfil)'], ['apple', 'Apple Music'], ['youtube', 'YouTube (canal)'], ['instagram', 'Instagram'],
    ['tiktok', 'TikTok'], ['bandcamp', 'Bandcamp'], ['soundcloud', 'SoundCloud'], ['web', 'Sitio web']];
const formState = {doc: null, photo: '', people: [], sending: false};
const formDraftKey = () => 'audiotaller-form-' + portalId;

function formDocUrl() {
    return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) + '/databases/(default)/documents/forms/' + portalId;
}
function formField(label, input, wide) {
    const box = node('label', 'f-field' + (wide ? ' wide' : '')); box.append(node('span', '', label), input); return box;
}
function formInput(name, placeholder, list, type) {
    const input = node('input'); input.name = name; input.placeholder = placeholder || ''; input.autocomplete = 'off';
    if (type) input.type = type;
    if (list) input.setAttribute('list', 'fl-' + list);
    input.maxLength = name === 'bio' ? 2000 : 200;
    return input;
}
function formSelect(name, options, empty) {
    const select = node('select'); select.name = name;
    if (empty) select.append(new Option(empty, ''));
    options.forEach(o => select.append(new Option(o, o)));
    return select;
}
function formPerson(person = {}) {
    const card = node('fieldset', 'f-person');
    card.append(node('legend', '', 'Persona'));
    const grid = node('div', 'f-grid');
    grid.append(formField('Nombre artístico *', formInput('nombre', 'Como figura en los créditos')),
        formField('Nombre y apellido legal', formInput('nombre_legal', 'Para registros y SADAIC')),
        formField('CUIT / CUIL', formInput('cuit', 'Solo números')), formField('Nacionalidad', formInput('nacionalidad', 'Argentina', 'pais')),
        formField('Mail', formInput('email', '', '', 'email')), formField('Teléfono / WhatsApp', formInput('telefono', '+54 9 …', '', 'tel')),
        formField('Instrumentos', formInput('instrumentos', 'Voz, guitarra criolla', 'instrumento')));
    const roles = node('div', 'f-roles'); roles.append(node('span', 'f-label', 'Roles'));
    FORM_ROLES.forEach(role => { const l = node('label', 'f-check'); const c = node('input'); c.type = 'checkbox'; c.value = role; c.dataset.role = '1'; l.append(c, document.createTextNode(' ' + role)); roles.append(l); });
    const rights = node('div', 'f-grid');
    rights.append(formField('¿Socia/o de SADAIC?', formSelect('sadaic_estado', ['Sí', 'No', 'En trámite', 'No sé'], 'Elegir…')), formField('N.º de socio SADAIC', formInput('sadaic', '')),
        formField('Código IPI (autor)', formInput('ipi', '9 a 11 dígitos')), formField('¿Asociada/o a AADI?', formSelect('aadi_estado', ['Sí', 'No', 'En trámite', 'No sé'], 'Elegir…')),
        formField('N.º AADI', formInput('aadi', '')));
    const remove = node('button', 'link', 'Quitar persona'); remove.type = 'button'; remove.onclick = () => { card.remove(); saveFormDraft(); };
    card.append(grid, roles, node('p', 'fine', 'SADAIC e IPI solo si escribe letra o música; AADI si toca o canta. «No sé» está bien: se completa después.'), rights, remove);
    for (const [key, value] of Object.entries(person)) {
        if (key === 'roles') card.querySelectorAll('[data-role]').forEach(c => { c.checked = (value || []).includes(c.value); });
        else { const input = card.querySelector('[name="' + key + '"]'); if (input) input.value = value || ''; }
    }
    return card;
}
function readArtistForm() {
    const form = el('artistForm'), val = name => (formTop(form, name)?.value || '').trim();
    const people = [...form.querySelectorAll('.f-person')].map(card => {
        const p = {roles: [...card.querySelectorAll('[data-role]:checked')].map(c => c.value)};
        card.querySelectorAll('input[name],select[name]').forEach(i => { p[i.name] = i.value.trim(); });
        return p;
    }).filter(p => p.nombre);
    const platforms = {};
    FORM_PLATFORMS.forEach(([key]) => { const v = val('plat_' + key); if (v) platforms[key] = v; });
    return {version: 1, proyecto: {nombre: val('nombre'), tipo_proyecto: val('tipo_proyecto'), genero: val('genero'), localidad: val('localidad'),
        provincia: val('provincia'), pais: val('pais'), sello: val('sello'), bio: val('bio'), imagen: formState.photo},
        personas: people, plataformas: platforms, primer_lanzamiento: !!form.querySelector('[name="primer_lanzamiento"]').checked,
        contacto: {nombre: val('contacto_nombre'), whatsapp: val('contacto_whatsapp'), email: val('contacto_email')}};
}
// Campo del proyecto (no de una persona): las personas repiten nombres como «nombre» o «email».
function formTop(form, name) { return [...form.querySelectorAll('[name="' + name + '"]')].find(i => !i.closest('.f-person')); }
function saveFormDraft() { if (!formState.sending && el('artistForm')) store.set(formDraftKey(), JSON.stringify(readArtistForm())); }
async function formPhoto(file) {
    if (!file || !/^image\/(png|jpeg)$/.test(file.type)) throw Error('Elegí una imagen JPG o PNG.');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(Error('No se pudo leer la imagen.')); i.src = url; });
        const k = Math.min(1, 700 / Math.max(img.width, img.height)), canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        formState.photo = canvas.toDataURL('image/jpeg', 0.85);
        el('formPhotoPreview').src = formState.photo; el('formPhotoPreview').hidden = false;
        saveFormDraft();
    } finally { URL.revokeObjectURL(url); }
}
function buildArtistForm(doc) {
    const section = node('section', 'f-wrap');
    const head = node('div', 'f-head');
    head.append(node('p', 'eyebrow', 'Ficha del artista'), node('h1', '', doc.artistName ? 'Datos de ' + doc.artistName : 'Tus datos de artista'),
        node('p', 'muted', (doc.producerName || 'Tu productor') + ' te pide estos datos para tus créditos, registros (SADAIC, AADI) y lanzamientos. '
            + 'Completá lo que sepas: lo que falte se puede ver después. El enlace vence el ' + new Date(doc.expiresAt).toLocaleDateString('es-AR', {day: 'numeric', month: 'long'}) + '.'));
    const form = node('form', 'f-form'); form.id = 'artistForm'; form.noValidate = true;
    Object.entries(FORM_LISTS).forEach(([key, values]) => { const dl = node('datalist'); dl.id = 'fl-' + key; values.forEach(v => dl.append(new Option(v))); form.append(dl); });
    // Proyecto
    const project = node('fieldset', 'f-card'); project.append(node('legend', '', '1 · Proyecto artístico'));
    const pg = node('div', 'f-grid');
    const nameInput = formInput('nombre', 'Luna Austral'); nameInput.value = doc.artistName || '';
    const photo = node('input'); photo.type = 'file'; photo.accept = 'image/jpeg,image/png';
    photo.onchange = () => formPhoto(photo.files[0]).catch(error => showError(error.message));
    const preview = node('img', 'f-photo'); preview.id = 'formPhotoPreview'; preview.alt = 'Foto elegida'; preview.hidden = true;
    const bio = node('textarea'); bio.name = 'bio'; bio.rows = 3; bio.maxLength = 2000; bio.placeholder = 'Dos o tres líneas sobre el proyecto';
    const country = formInput('pais', 'Argentina', 'pais'); country.value = 'Argentina';
    pg.append(formField('Nombre artístico *', nameInput, true), formField('Tipo de proyecto', formSelect('tipo_proyecto', FORM_TYPES)),
        formField('Género principal', formInput('genero', 'Elegí o escribí', 'genero')), formField('Localidad', formInput('localidad', 'Mar del Plata')),
        formField('Provincia', formInput('provincia', 'Buenos Aires', 'provincia')), formField('País', country), formField('Sello (si tiene)', formInput('sello', 'Independiente')),
        formField('Foto o logo (JPG o PNG)', photo), preview, formField('Biografía corta', bio, true));
    project.append(pg);
    // Personas
    const people = node('fieldset', 'f-card'); people.append(node('legend', '', '2 · Integrantes y autores'));
    const list = node('div', 'f-people'); list.id = 'formPeople';
    const add = node('button', 'ghost', '+ Agregar persona'); add.type = 'button'; add.onclick = () => { list.append(formPerson()); };
    people.append(node('p', 'muted', 'Cargá a cada persona una vez: integrantes, quienes escriben letra o música y quien produce. No se piden datos bancarios.'), list, add);
    // Plataformas
    const plat = node('fieldset', 'f-card'); plat.append(node('legend', '', '3 · Plataformas'));
    const platGrid = node('div', 'f-grid');
    FORM_PLATFORMS.forEach(([key, label]) => platGrid.append(formField(label, formInput('plat_' + key, 'https://…'))));
    const first = node('label', 'f-check'); const firstBox = node('input'); firstBox.type = 'checkbox'; firstBox.name = 'primer_lanzamiento';
    first.append(firstBox, document.createTextNode(' Es mi primer lanzamiento: todavía no tengo perfiles'));
    plat.append(platGrid, first);
    // Contacto
    const contact = node('fieldset', 'f-card'); contact.append(node('legend', '', '4 · Contacto'));
    const cg = node('div', 'f-grid');
    cg.append(formField('Persona de contacto', formInput('contacto_nombre', 'Manager o integrante')), formField('WhatsApp', formInput('contacto_whatsapp', '+54 9 …', '', 'tel')),
        formField('Mail', formInput('contacto_email', '', '', 'email')));
    contact.append(cg);
    const send = node('button', 'primary', 'Enviar mis datos'); send.id = 'formSend';
    const status = node('p', 'muted'); status.id = 'formStatus'; status.setAttribute('role', 'status');
    form.append(project, people, plat, contact,
        node('p', 'fine', 'Tus datos llegan solo a ' + (doc.producerName || 'tu productor') + '. Se pueden enviar una vez; cuando los importa a AudioTaller se borran del portal.'),
        send, status);
    section.append(head, form);
    // Borrador guardado en este dispositivo
    let draft = null; try { draft = JSON.parse(store.get(formDraftKey()) || 'null'); } catch { draft = null; }
    const persons = draft?.personas?.length ? draft.personas : [{nombre: doc.artistName || '', roles: ['Intérprete']}];
    persons.forEach(p => list.append(formPerson(p)));
    if (draft) {
        const p = draft.proyecto || {};
        for (const [k, v] of Object.entries(p)) { const i = formTop(form, k); if (i && k !== 'imagen' && v) i.value = v; }
        if (p.imagen) { formState.photo = p.imagen; preview.src = p.imagen; preview.hidden = false; }
        for (const [k, v] of Object.entries(draft.plataformas || {})) { const i = form.querySelector('[name="plat_' + k + '"]'); if (i) i.value = v; }
        for (const [k, v] of Object.entries(draft.contacto || {})) { const i = form.querySelector('[name="contacto_' + k + '"]'); if (i) i.value = v; }
        firstBox.checked = !!draft.primer_lanzamiento;
    }
    form.addEventListener('input', saveFormDraft); form.addEventListener('change', saveFormDraft);
    form.onsubmit = event => { event.preventDefault(); submitArtistForm().catch(error => { formState.sending = false; send.disabled = false; status.textContent = ''; showError(error.message); }); };
    return section;
}
async function submitArtistForm() {
    const data = readArtistForm();
    if (!data.proyecto.nombre) throw Error('Escribí el nombre artístico del proyecto.');
    if (!data.personas.length) throw Error('Cargá al menos una persona (nombre artístico).');
    const text = JSON.stringify(data);
    if (text.length > 680000) throw Error('La foto es muy pesada. Elegí otra más chica.');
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