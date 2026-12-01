function songRow(s){return `<div class="item"><b>♫ ${esc(s.titulo)}</b><button onclick="openSong('${s.id}')">Producción</button></div>`}async function version(id){let comentario=prompt('Describe los cambios de esta versión:')||'';try{await api('/api/sesiones/'+id+'/versiones',body({comentario}));openSong(currentSong.id)}catch(e){alert(e.message)}}
const $ = id => document.getElementById(id);
let artist, currentAlbum, currentSong, editing, photo, selectedPhoto;
let previewUrl;
const pages = ['home', 'manager', 'profile', 'editor', 'artistPane', 'albumPane', 'songPane', 'arrangements', 'globalProjects', 'catalogPane', 'playlistsPane', 'trashPane', 'composition', 'beats', 'scores', 'lyrics', 'entidades', 'feedbackPane', 'creditsPane', 'exportPane', 'artistsPane', 'launchesPane', 'avPane', 'configPane', 'pluginsPane', 'budgetsPane', 'portalPane', 'loudnessPane', 'recPlanPane', 'studiosPane'];
const trail = ['home'];
function display() {
    const page = trail.at(-1);
    const visible = page === 'projectManager' ? 'globalProjects' : page;
    pages.forEach(id => { $(id).hidden = id !== visible; });
    $('moduleTabs').hidden = page !== 'manager';
    $('peopleTab').setAttribute('aria-pressed', page === 'manager');
    $('productionsTab').setAttribute('aria-pressed', page === 'projectManager');
    if (page === 'projectManager') loadGlobalProjects();
    if (page !== 'songPane' && page !== 'catalogPane') disposeWavePlayers();
    document.querySelectorAll('main audio').forEach(audio => audio.pause());
    if (typeof comp !== 'undefined' && (page !== 'composition' || comp.tab !== 'beats')) comp.audio.pause();
    $('nav').hidden = page === 'home';
    $('sideHome').setAttribute('aria-current', page === 'home' ? 'page' : 'false');
    const peoplePage = ['manager', 'profile', 'editor', 'artistsPane'].includes(page) && !trail.includes('projectManager');
    const productionPage = ['projectManager', 'artistPane', 'albumPane', 'songPane', 'creditsPane', 'exportPane'].includes(page) || (['profile', 'editor'].includes(page) && trail.includes('projectManager'));
    $('sideArtists').setAttribute('aria-current', peoplePage ? 'page' : 'false');
    $('sideProductions').setAttribute('aria-current', productionPage ? 'page' : 'false');
    $('sideArrangements').setAttribute('aria-current', page === 'arrangements' ? 'page' : 'false');
    const compositionLabels = {composition:'Composición',beats:'Beats',scores:'Partituras',lyrics:'Letras'};
    $('sideComposition').setAttribute('aria-current', compositionLabels[page] ? 'page' : 'false');
    $('sideEntities').setAttribute('aria-current', page === 'entidades' ? 'page' : 'false');
    if (page !== 'arrangements') $('takePlayer')?.pause();
    const projectPath = trail.includes('projectManager');
    const manager = projectPath ? 'Gestión de producciones' : 'Gestión de artistas';
    const artistLabel = ['profile', 'artistPane', 'editor', 'songPane'].includes(page) && artist ? ' › ' + esc(artist.nombre) : '';
    $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> › <button onclick="openArtistManager(${projectPath})">${manager}</button>${artistLabel}`;
    if (page === 'arrangements' && $('crumbPath')) $('crumbPath').innerHTML = '<button onclick="go(\'home\')">Inicio</button> › Arreglos';
    if (compositionLabels[page]) {
        // Las listas son el primer nivel (sin ruta); la herramienta de trabajo muestra «Atrás | Beats › Banco de beats».
        $('crumbPath').innerHTML = page === 'composition' ? `<button onclick="compGo(comp.tab)">${compositionLabels[comp.tab]}</button> › ${COMP_TOOL_LABELS[comp.tab]}` : compositionLabels[page];
        if(page==='beats') loadBeats();
        if(page==='scores') loadScores();
        if(page==='lyrics') loadLyrics();
    }
    if (page === 'recPlanPane') $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> › <button onclick="back()">${esc(currentSong?.titulo || 'Canción')}</button> › Plan de grabación`;
    if(page==='entidades') $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> › Entidades`;
    if (page === 'songPane' && currentSong && workflow) renderWorkflow();
    if (page === 'albumPane' && currentAlbum) renderAlbumPage();
    if (page === 'catalogPane') { $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> › Mediateca`; loadCatalog(); }
    if (page === 'playlistsPane') { $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> › Playlist`; loadPlaylists(); }
    $('sideCatalog').setAttribute('aria-current',page === 'catalogPane' ? 'page' : 'false');
    $('sidePlaylists').setAttribute('aria-current',page === 'playlistsPane' ? 'page' : 'false');
    $('sideTrash').setAttribute('aria-current',page === 'trashPane' ? 'page' : 'false');
    if (page === 'trashPane') { $('crumbPath').innerHTML = `<button onclick="go('home')">Inicio</button> > Papelera`; loadTrash(); }
    $('error').textContent = '';
    window.scrollTo(0, 0);
    if (page === 'profile' && artist) renderProfile();
    if (visible === 'manager') {
        const projects = page === 'projectManager';
        $('managerTitle').textContent = projects ? 'Gestión de producciones' : 'Gestión de artistas';
        $('managerDescription').textContent = projects ? 'Elegí un artista para gestionar sus discos y canciones.' : 'Buscá un artista para consultar o modificar su ficha.';
        loadLibrary();
    }
    if (typeof studioDisplayHook === 'function') studioDisplayHook(page);
}
function go(page, force) {
    if (!force && trail.at(-1) === 'songPane' && page !== 'songPane' && hasUnsavedSongNotes()) {
        appConfirm({title: 'Notas sin guardar', message: 'Hay notas sin guardar. Se conservarán como borrador mientras esta ventana siga abierta. ¿Querés continuar?', confirmLabel: 'Continuar', danger: false}).then(ok => ok && go(page, true));
        return;
    }
    if (page === 'home') trail.splice(1);
    else if (trail.at(-1) !== page) trail.push(page);
    display();
}
function back(force) {
    if (!force && trail.at(-1) === 'songPane' && hasUnsavedSongNotes()) {
        appConfirm({title: 'Notas sin guardar', message: 'Hay notas sin guardar. Se conservarán como borrador mientras esta ventana siga abierta. ¿Querés volver?', confirmLabel: 'Volver', danger: false}).then(ok => ok && back(true));
        return;
    }
    if (!force && trail.at(-1) === 'composition' && typeof comp !== 'undefined' && comp.lyricDirty) {
        appConfirm({title: 'Cambios sin guardar', message: 'Hay cambios sin guardar en la letra. ¿Salir igual?', confirmLabel: 'Descartar y salir', danger: true}).then(ok => { if (ok) { comp.lyricDirty = false; back(true); } });
        return;
    }
    if (trail.length > 1) trail.pop();
    display();
}
async function api(url, options = {}) {
    const response = await fetch(url, {headers: {'Content-Type': 'application/json'}, ...options});
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw Error(error.error || 'No se pudo completar la operación.');
    }
    const data = await response.json();
    // Todo lo que se borra o se quita se puede deshacer (undo.js): el servidor devuelve la marca del cambio.
    const token = response.headers.get('X-Deshacer');
    if (token && typeof atUndoServer === 'function' && !options.noUndo) atUndoServer(token, url, options);
    return data;
}
const body = data => ({method: 'POST', body: JSON.stringify(data)});
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
function report(error) { $('error').textContent = error.message; }
window.addEventListener('unhandledrejection', event => report(event.reason));
// El modo de vista se conserva mientras la ventana está abierta.
let compactArtists = false;
let searchSequence = 0;
function openArtistManager(projects = false) {
    trail.splice(1);
    go(projects ? 'projectManager' : 'manager');
}
function setArtistView(compact) {
    compactArtists = compact;
    $('library').classList.toggle('compact', compact);
    $('artistGrid').setAttribute('aria-pressed', !compact);
    $('artistList').setAttribute('aria-pressed', compact);
}
function artistInitials(name) {
    return esc(name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
}
function artistTotals(row) {
    return countLabel(row.discos ?? 0, 'disco', 'discos') + ' · ' + countLabel(row.canciones ?? 0, 'canción', 'canciones');
}
async function loadLibrary() {
    const sequence = ++searchSequence;
    const page = trail.at(-1);
    const projects = page === 'projectManager';
    const query = $('query').value.trim();
    $('query').placeholder = projects ? 'Buscar artista, disco o canción…' : 'Buscar nombre, grupo, instrumento o especialidad…';
    try {
        let rows = await api('/api/personas');
        peopleCache = rows;
        await renderCategoryChips();
        const typeFilter = $('typeFilter');
        const oldFilter = typeFilter.value;
        typeFilter.innerHTML = '<option value="">Todas las clasificaciones</option>' + categoryNames.map(name => '<option>' + esc(name) + '</option>').join('');
        typeFilter.value = oldFilter;
        if (sequence !== searchSequence || page !== trail.at(-1)) return;
        const hasArtists = rows.length > 0;
        rows = rows.filter(row => projectText([row.nombre, ...row.roles, ...row.instrumentos,
            ...row.especialidades, ...row.participaciones.map(p => p.grupo)].join(' ')).includes(projectText(query)));
        if (activeCategory) rows = rows.filter(row => row.roles.includes(activeCategory));
        rows = rows.filter(row => !$('typeFilter').value || row.roles.includes($('typeFilter').value));
        const order = $('sort').value;
        rows.sort((a, b) => {
            const name = a.nombre.localeCompare(b.nombre, 'es');
            const date = (a.creado || '').localeCompare(b.creado || '');
            return order === 'new' ? -date || name : order === 'old' ? date || name : order === 'desc' ? -name : name;
        });
        setArtistView(compactArtists);
        $('library').innerHTML = rows.map(row => `
            <article class="card tile artist-tile">
              <button class="artist-open" onclick="selectPerson('${row.id}')">
                <span class="cover">${projectImage(row.imagen, artistInitials(row.nombre))}</span>
                <span class="tile-body"><strong>${esc(row.nombre)}</strong><span class="muted">${esc(row.roles.join(' · '))}</span><small>${esc([...row.instrumentos,...row.especialidades].join(' · '))}</small><small>${artistTotals(row)}</small></span>
              </button>
              <details><summary aria-label="Opciones de ${esc(row.nombre)}">•••</summary>
                <button class="alt" onclick="editArtist('${row.id}')">Editar artista</button>
                <button class="alt" onclick="openArtist('${row.id}', ${!projects})">${projects ? 'Ver ficha' : 'Ver producciones'}</button>
              </details>
            </article>`).join('') +
            '<button class="card artist-new" onclick="editArtist()"><span>＋</span>Nuevo artista</button>';
        $('count').textContent = rows.length ? countLabel(rows.length, 'artista', 'artistas') :
            !hasArtists && !query ? 'Todavía no registraste artistas. Creá el primero para comenzar.' : 'No hay artistas que coincidan.';
    } catch (error) { report(error); }
}
async function openArtist(id, projects = false) {
    artist = await api('/api/artistas/' + id);
    if (!projects) {
        renderProfile();
        go('profile');
        return;
    }
    $('artistName').textContent = artist.nombre;
    renderArtistSocials();
    go('artistPane');
    await loadProjects(true);
}
function addMember(member = {}) {
    const block = document.createElement('fieldset');
    block.innerHTML = ['nombre','rol','telefono','correo'].map((key, i) =>
        `<label>${['Nombre','Rol o instrumento','Teléfono','Correo'][i]}<input data-key="${key}" value="${esc(member[key])}"></label>`
    ).join('') + '<button type="button" class="alt">Quitar integrante</button>';
    block.querySelector('button').onclick = () => block.remove();
    $('members').append(block);
}
// Alta y edición de artistas: siempre por el flujo nuevo (Artistas › Nuevo artista). La ficha anterior queda como «Datos adicionales».
async function editArtist(id, addContact = false) {
    if (addContact && id) return editArtistLegacy(id, true);
    go('artistsPane');
    ppl.list = await api('/api/artistas-rediseno');
    startWizard(id || undefined);
}
async function editArtistLegacy(id, addContact = false) {
    const data = id ? await api('/api/artistas/' + id) : {};
    const professional = id ? await api('/api/personas/' + id) : null;
    editing = id;
    photo = data.imagen || '';
    selectedPhoto = null;
    $('photoStatus').textContent = '';
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    $('artistForm').reset();
    await setupProfessionalForm(data, professional);
    $('members').replaceChildren();
    const {integrantes = [], redesSociales = [], ...profile} = data.perfil || {};
    for (const [key, value] of Object.entries({...profile, nombre: data.nombre || '', tipo: data.tipo || 'Artista'})) {
        const field = $('artistForm').elements.namedItem(key);
        if (field && !['instrumentos','especialidades','tipo'].includes(key)) field.value = value;
    }
    integrantes.forEach(addMember);
    $('legacySocial').hidden = !profile.redes;
    $('socialRows').replaceChildren();
    socialAccounts = [...redesSociales];
    renderSocials($('savedSocials'), socialAccounts, true);
    setupSocialInput();
    $('preview').hidden = !photo;
    if (photo) $('preview').src = photo;
    $('formTitle').textContent = id ? 'Editar artista' : 'Nuevo artista, grupo o banda';
    go('editor');
    if (addContact) {
        addMember();
        $('members').lastElementChild.querySelector('input').focus();
    }
}
async function saveArtist(event) {
    event.preventDefault();
    const button = $('save');
    button.disabled = true;
    try {
        const {nombre, tipo, ...perfil} = Object.fromEntries(new FormData(event.target));
        perfil.roles = [...new Set([tipo, ...Array.from($('extraRoles').selectedOptions, option => option.value)])];
        perfil.instrumentos = splitTags(perfil.instrumentos);
        perfil.especialidades = splitTags(perfil.especialidades);
        perfil.integrantes = [...$('members').children].map(block =>
            Object.fromEntries([...block.querySelectorAll('input')].map(input => [input.dataset.key,input.value.trim()]))
        ).filter(member => Object.values(member).some(Boolean));
        if ($('socialUser').value.trim() && !confirmSocial()) return;
        perfil.redesSociales = socialAccounts;
        const file = selectedPhoto;
        if (file) {
            if (file.size > 2 * 1024 * 1024 || !['image/png','image/jpeg'].includes(file.type)) {
                throw Error('Elegí una imagen JPG o PNG de hasta 2 MB.');
            }
            photo = await new Promise((resolve,reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }
        const previousProfile = editing ? (await api('/api/artistas/' + editing)).perfil : {};
        Object.assign(perfil, {...previousProfile, ...perfil});
        await api('/api/artistas' + (editing ? '/' + editing : ''), body({nombre,tipo,perfil,imagen:photo}));
        if (editing) {
            if (artist?.id === editing) {
                artist = {...artist, nombre: nombre.trim(), tipo, perfil, imagen: photo};
                $('artistName').textContent = nombre;
                renderArtistSocials();
                renderProfile();
                if (trail.at(-2) === 'artistPane') await loadProjects();
            }
            back();
        } else {
            if (['manager', 'projectManager'].includes(trail.at(-2))) back();
            else { trail.pop(); go('manager'); }
        }
    } catch (error) { report(error); }
    finally { button.disabled = false; }
}
// La primera pantalla depende de funciones de los módulos cargados después.
// Esperar al documento completo evita cortar este archivo antes de inicializar
// las redes sociales y los demás controles del artista.
window.addEventListener('DOMContentLoaded', () => display(), {once:true});

function fileDrag(event) {
    return Array.from(event.dataTransfer?.types || []).includes('Files');
}

// Impide que WebView abra un archivo soltado fuera de una zona.
for (const name of ['dragover', 'drop']) {
    window.addEventListener(name, event => {
        if (fileDrag(event)) event.preventDefault();
    });
}

function bindDropZone(zone, receive) {
    const input = zone.querySelector('input');
    input.addEventListener('change', () => {
        const files = Array.from(input.files);
        input.value = '';
        if (files.length) receive(files);
    });
    zone.addEventListener('dragover', event => {
        if (!fileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        zone.classList.add('is-dragging');
    });
    zone.addEventListener('dragleave', event => {
        if (!zone.contains(event.relatedTarget)) zone.classList.remove('is-dragging');
    });
    zone.addEventListener('drop', event => {
        if (!fileDrag(event)) return;
        event.preventDefault();
        zone.classList.remove('is-dragging');
        const files = Array.from(event.dataTransfer.files);
        if (files.length) receive(files);
    });
}

bindDropZone($('photoZone'), files => {
    const [file] = files;
    if (files.length !== 1 || file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png'].includes(file.type)) {
        $('photoStatus').textContent = 'Elegí una sola imagen JPG o PNG de hasta 2 MB.';
        return;
    }
    selectedPhoto = file;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    $('preview').src = previewUrl;
    $('preview').hidden = false;
    $('photoStatus').textContent = file.name;
});

function bindAttachments(songId) {
    for (const zone of document.querySelectorAll('[data-attachment]')) {
        const status = zone.querySelector('[role="status"]');
        const url = '/api/canciones/' + songId + '/adjuntos/' + zone.dataset.attachment;
        let pending = Promise.resolve();
        bindDropZone(zone, files => {
            pending = pending.then(async () => {
                status.textContent = 'Guardando archivos…';
                const saved = [];
                const failed = [];
                for (const file of files) {
                    const form = new FormData();
                    form.append('file', file);
                    try {
                        const response = await fetch(url, {method: 'POST', body: form});
                        if (!response.ok) throw Error();
                        saved.push(file.name);
                    } catch {
                        failed.push(file.name);
                    }
                }
                status.textContent = [
                    saved.length ? 'Guardados: ' + saved.join(', ') : '',
                    failed.length ? 'No se pudieron guardar: ' + failed.join(', ') : ''
                ].filter(Boolean).join(' · ');
            });
        });
    }
}

const socialNetworks = new Map([
    ['Instagram', ['https://www.instagram.com/', '@']],
    ['TikTok', ['https://www.tiktok.com/@', '@']],
    ['YouTube', ['https://www.youtube.com/@', '@']],
    ['Facebook', ['https://www.facebook.com/', '@']],
    ['X', ['https://x.com/', '@']],
    ['SoundCloud', ['https://soundcloud.com/', '@']],
    ['Bandcamp', ['https://', '', '.bandcamp.com']]
]);

function socialUrl(red, value) {
    const network = socialNetworks.get(red);
    const user = value.trim().replace(/^@/, '');
    if (!network || !/^[a-z0-9_.-]+$/i.test(user) || /^\.+$/.test(user)) return '';
    const [base, , suffix = ''] = network;
    if (suffix && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(user)) return '';
    return base + encodeURIComponent(user) + suffix;
}


const socialIcons = {
    Instagram: ['#a62d69', '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.2"/>'],
    TikTok: ['#121212', '<path d="M14 3h3c.4 2.2 1.7 3.5 4 3.8v3a8 8 0 0 1-4-1.4v7.1a5.5 5.5 0 1 1-5.5-5.5v3a2.5 2.5 0 1 0 2.5 2.5z"/>'],
    YouTube: ['#cf1414', '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 8 6 4-6 4z" fill="#cf1414"/>'],
    Facebook: ['#1765ce', '<path d="M14 22v-9h3l.5-3H14V8c0-1 .4-2 2-2h2V3h-3c-3 0-5 2-5 5v2H7v3h3v9z"/>'],
    X: ['#101010', '<path d="M4 3h5l4 6 5-6h2l-6 7 7 11h-5l-5-7-6 7H3l7-8zm3 2 10 14h1L8 5z"/>'],
    SoundCloud: ['#b94408', '<path d="M10 16V7a5 5 0 0 1 8 3 3 3 0 1 1 1 6zM7 8h2v8H7zm-3 2h2v6H4zm-3 2h2v3H1z"/>'],
    Bandcamp: ['#216a80', '<path d="M7 6h15l-5 12H2z"/>']
};
let socialAccounts = [];

function setupSocialInput() {
    $('socialRows').innerHTML = `
        <label>Red social<select id="socialNetwork">${[...socialNetworks.keys()].map(name => `<option>${name}</option>`).join('')}</select></label>
        <label>Usuario<input id="socialUser" autocomplete="off"></label>
        <button type="button" class="alt" onclick="confirmSocial()">＋ Agregar</button>`;
    const network = $('socialNetwork');
    const user = $('socialUser');
    const updatePlaceholder = () => { user.placeholder = socialNetworks.get(network.value)[1] + 'usuario'; };
    network.addEventListener('change', updatePlaceholder);
    user.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        confirmSocial();
    });
    updatePlaceholder();
}

function confirmSocial() {
    const red = $('socialNetwork').value;
    const input = $('socialUser');
    const usuario = input.value.trim();
    const url = socialUrl(red, usuario);
    if (!url) {
        report(Error('Ingresá un usuario válido para ' + red + '.'));
        input.focus();
        return false;
    }
    if (!socialAccounts.some(account => socialUrl(account.red, account.usuario) === url)) {
        socialAccounts.push({red, usuario});
    }
    input.value = '';
    $('error').textContent = '';
    renderSocials($('savedSocials'), socialAccounts, true);
    return true;
}

function renderSocials(container, accounts, editable = false) {
    container.replaceChildren();
    accounts.forEach(({red, usuario}, index) => {
        const url = socialUrl(red, usuario);
        if (!url) return;
        const [color, icon] = socialIcons[red];
        const badge = document.createElement('span');
        badge.className = 'social-badge';
        const link = document.createElement('a');
        link.className = 'social-icon';
        link.style.setProperty('--brand', color);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = red + ' · ' + usuario;
        link.setAttribute('aria-label', 'Abrir ' + link.title);
        link.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${icon}</svg>`;
        badge.append(link);
        if (editable) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'alt';
            remove.textContent = '×';
            remove.setAttribute('aria-label', 'Quitar ' + link.title);
            remove.onclick = () => {
                accounts.splice(index, 1);
                renderSocials(container, accounts, true);
            };
            badge.append(remove);
        }
        container.append(badge);
    });
}

function renderArtistSocials() {
    renderSocials($('artistSocials'), artist.perfil?.redesSociales || []);
}

async function openProjectFromProfile(kind) {
    await openArtist(artist.id, true);
    projectForm(kind);
}

// Solo los correos, números internacionales y URL web reconocibles se convierten en enlaces.
function contactMarkup(value, kind) {
    return String(value || '').split(/[,;\n]+/).filter(part => part.trim()).map(part => {
        const label = part.trim();
        let url;
        if (kind === 'mail' && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(label)) url = 'mailto:' + label;
        if (kind === 'phone' && /^\+[0-9 ()-]+$/.test(label)) {
            const digits = label.replace(/\D/g, '');
            if (/^[1-9][0-9]{7,14}$/.test(digits)) url = 'https://wa.me/' + digits;
        }
        if (kind === 'web' && /^https?:\/\//i.test(label)) {
            try { url = new URL(label).href; } catch { /* Mostrar el texto original. */ }
        }
        return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label);
    }).join('<br>');
}

function profileFields(fields) {
    return fields.map(([label, value, kind]) => `<div><dt>${label}</dt><dd>${(kind ? contactMarkup(value, kind) : esc(value)) || '—'}</dd></div>`).join('');
}

function renderProfile() {
    const profile = artist.perfil || {};
    $('profileName').textContent = artist.nombre;
    $('profileCounts').textContent = artist.tipo + ' · ' + artistTotals(artist);
    $('profileAvatar').innerHTML = projectImage(artist.imagen, artistInitials(artist.nombre));
    $('profileImage').hidden = !artist.imagen;
    if (artist.imagen) $('profileImage').src = artist.imagen;
    $('profileMain').innerHTML = profileFields([
        ['Tipo', artist.tipo], ['Formación', profile.formacion],
        ['Año de inicio', profile.anio], ['Estado', profile.estado]
    ]);
    $('profileContact').innerHTML = profileFields([
        ['Correos', profile.correos, 'mail'], ['Teléfonos / WhatsApp', profile.telefonos, 'phone'],
        ['Sitio web', profile.web, 'web'], ['Redes guardadas como texto', profile.redes], ['Notas', profile.notas]
    ]);
    $('profileMembers').innerHTML = (profile.integrantes || []).map(member => `
        <fieldset><legend>${esc(member.nombre || 'Integrante')}</legend><dl>${profileFields([
            ['Rol o instrumento', member.rol], ['Teléfono', member.telefono, 'phone'], ['Correo', member.correo, 'mail']
        ])}</dl></fieldset>`
    ).join('') || '<p class="muted">Sin integrantes registrados.</p>';
    renderSocials($('profileSocials'), profile.redesSociales || []);
}
// En la app de escritorio (sobre todo en Mac) la ventana no descarga archivos: un enlace «download»
// reemplazaba AudioTaller por el archivo y al cerrarlo se cerraba la app. Se guarda con el diálogo del sistema.
document.addEventListener('click', event => {
    const link = event.target.closest?.('a[download]');
    if (!link || !window.pywebview?.api?.save_download) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    if (/\.pdf$|\/pdf$/i.test(url.pathname)) { openPdf(url.pathname + url.search, link.getAttribute('download') || '').catch(error => report(error)); return; }
    window.pywebview.api.save_download(url.pathname + url.search, link.getAttribute('download') || '')
        .then(path => { if (path) notify('Guardado en ' + path); })
        .catch(error => report(error));
}, true);
// Los PDF se abren directo en el lector predeterminado o el navegador; solo si no hay ninguno se ofrece guardarlo.
async function openPdf(url, name = '') {
    if (!window.pywebview?.api?.open_pdf) { window.open(url, '_blank', 'noopener'); return; }
    const result = await window.pywebview.api.open_pdf(url);
    if (result?.ok) return notify('Abriendo el PDF…');
    if (!await appConfirm({title: 'No hay un lector de PDF', message: 'No encontré un programa para abrir PDF en esta computadora.', detail: 'Podés guardarlo y verlo después, o instalar un lector (por ejemplo Adobe Acrobat Reader) o abrirlo con tu navegador.', confirmLabel: 'Guardar PDF', danger: false})) return;
    const path = await window.pywebview.api.save_download(url, name);
    if (path) notify('Guardado en ' + path);
}
// Igual para «Abrir» archivos de la app en otra ventana: se abren con el programa del sistema.
document.addEventListener('click', event => {
    const link = event.target.closest?.('a[target="_blank"]:not([download])');
    if (!link || !window.pywebview?.api?.open_download) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    window.pywebview.api.open_download(url.pathname + url.search).catch(error => report(error));
}, true);
// Ícono de PDF para los botones de manuales y guías.
const PDF_ICON = '<svg class="pdf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#E5484D"/><path d="M14 2v5h5" fill="#FF9EA1"/><text x="12" y="17.5" text-anchor="middle" font-size="6.4" font-weight="800" fill="#fff" font-family="Inter,Arial">PDF</text></svg>';
// Playlist plegable en el menú lateral (se recuerda la elección).
function togglePlaylistFold(force) {
    const folded = force ?? !document.body.classList.contains('pl-folded');
    document.body.classList.toggle('pl-folded', folded);
    document.getElementById('foldPlaylists')?.setAttribute('aria-expanded', String(!folded));
    try { localStorage.setItem('audiotaller-playlist-plegada', folded ? '1' : '0'); } catch {}
}
try { if (localStorage.getItem('audiotaller-playlist-plegada') === '1') document.addEventListener('DOMContentLoaded', () => togglePlaylistFold(true)); } catch {}

// Un solo audio a la vez en toda la app: cuando un reproductor empieza, se pausan los demás
// (canción, catálogo, playlist, disco, beats, devoluciones y el multipista de Arreglos).
// Antes podían sonar dos a la vez y el catálogo o la playlist seguían sonando en otra sección sin forma de pararlos.
const audioInUse = new Set();
function isMultitrackPlayer(media) {   // las pistas del multipista viejo de Arreglos suenan juntas a propósito
    return typeof arr !== 'undefined' && arr.players instanceof Map && [...arr.players.values()].includes(media);
}
function pauseOtherMedia(except) {
    const together = media => (isMultitrackPlayer(media) && isMultitrackPlayer(except))
        || (media.dataset?.abGroup && media.dataset.abGroup === except?.dataset?.abGroup);   // las dos versiones de un A/B suenan juntas
    for (const media of audioInUse) if (media !== except && !media.paused && !together(media)) media.pause();
}
const nativeMediaPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function (...args) {
    pauseOtherMedia(this);
    if (!isMultitrackPlayer(this) && typeof arr !== 'undefined' && arr.playing && typeof arrStop === 'function') arrStop();
    audioInUse.add(this);
    return nativeMediaPlay.apply(this, args);
};