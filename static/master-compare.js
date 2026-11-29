// Producciones › Comparar masters: balance tonal de tu master contra una referencia a lo largo de toda la canción.
// Los WAV y AIFF se leen por partes (ventanas repartidas en toda la duración) sin cargarlos enteros: sirve para
// 32 bits flotantes y 96/192 kHz. MP3, FLAC o M4A (referencias livianas) los decodifica el navegador.
// Los originales solo se leen.
const mc = {a: null, b: null, result: null, busy: '', q: {a: '', b: ''}, options: {a: [], b: []}};
const MC_REGIONS = [
    ['Subgraves', 20, 60], ['Graves', 60, 250], ['Medios graves', 250, 500], ['Medios', 500, 2000],
    ['Medios agudos', 2000, 4000], ['Presencia', 4000, 6000], ['Brillo', 6000, 12000], ['Aire', 12000, 20000],
];
const MC_TOOLS = {
    Subgraves: 'filtro pasa altos suave, shelving de graves o compresión multibanda en el grave',
    Graves: 'shelving o paramétrico ancho de 80 Hz a 200 Hz; revisá la relación bombo/bajo',
    'Medios graves': 'paramétrico de 250 Hz a 500 Hz (la zona del «barro»)',
    Medios: 'paramétrico ancho; muchas veces es la voz o las guitarras',
    'Medios agudos': 'paramétrico o EQ dinámico de 2 kHz a 4 kHz (zona que cansa el oído)',
    Presencia: 'EQ dinámico o de-esser si es dureza; shelving si falta definición',
    Brillo: 'shelving de agudos o de-esser si son las eses y los platillos',
    Aire: 'shelving tipo Pultec de 10 kHz a 16 kHz',
};
const MC_PLUGINS = [
    ['Metric AB', 'ADPTR Audio', /metric ?ab/i], ['MCompare', 'MeldaProduction', /mcompare/i], ['Magic AB', 'Sample Magic', /magic ?ab/i],
    ['REFERENCE', 'Mastering The Mix', /^reference/i], ['Diffonic', 'Diffonic', /diffonic/i],
];

function renderMasterCompare(root) {
    const pick = side => {
        const src = mc[side];
        return `<div class="card mc-pick"><div class="eyebrow">${side === 'a' ? 'Mi master' : 'Referencia'}</div>
          ${src ? `<div class="mc-src"><b>${esc(src.label)}</b><small class="muted">${esc(src.detail || '')}</small>
            <button class="alt" onclick="mc.${side}=null;mc.result=null;renderGlobalProjects()">Cambiar</button></div>`
          : `<label class="search-box"><input id="mcSearch${side}" type="search" placeholder="Buscar en tu catálogo (título, artista, archivo)…" value="${esc(mc.q[side])}"></label>
            <div class="mc-options" id="mcOptions${side}">${mcOptions(side)}</div>
            <label class="mk-btn mc-file">Elegir un archivo de la compu…<input type="file" accept=".wav,.wave,.aif,.aiff,.aifc,.mp3,.flac,.m4a,.aac,.ogg,audio/*" hidden onchange="mcPickFile('${side}',this.files[0])"></label>`}</div>`;
    };
    root.innerHTML = `
      <header class="mk-head"><h1>Producciones</h1><p class="muted">Compará el balance tonal de tu master con una referencia en toda la canción.</p></header>
      <div class="prod-bar">${prodMediaSeg()}</div>
      <div class="mc-grid">${pick('a')}${pick('b')}</div>
      <div class="row-tight mc-go"><button class="btn-primary" ${mc.a && mc.b && !mc.busy ? '' : 'disabled'} onclick="mcRun().catch(mcFail)">Comparar</button>
        <span class="muted" id="mcStatus" role="status">${esc(mc.busy)}</span></div>
      <div id="mcResult">${mc.result ? mcReport(mc.result) : `<p class="muted">Elegí tu master y una referencia del mismo género. Las dos se comparan a igual nivel: lo que ves es el balance tonal, no cuál suena más fuerte.</p>`}</div>
      ${mcPluginsCard()}`;
    for (const side of ['a', 'b']) {
        const box = $('mcSearch' + side);
        if (box) box.oninput = () => { mc.q[side] = box.value; mcSearch(side).catch(report); };
        if (box && !mc.options[side].length) mcSearch(side).catch(report);
    }
}
function prodMediaSeg() {
    return `<div class="seg big" role="radiogroup" aria-label="Tipo de producción">${[['audio', 'Audio'], ['audiovisual', 'Audiovisual'], ['masters', 'Comparar masters']].map(([k, l]) =>
        `<button role="radio" aria-checked="${prod.media === k}" class="${prod.media === k ? 'is-on' : ''}" onclick="prod.media='${k}';renderGlobalProjects()">${l}</button>`).join('')}</div>`;
}
async function mcSearch(side) {
    const query = mc.q[side];
    const result = await api('/api/catalogo?limit=60&q=' + encodeURIComponent(query));
    if (query !== mc.q[side]) return;
    // Primero los masters (etapa de mastering) y los más nuevos.
    mc.options[side] = (result.audios || []).filter(a => a.disponible).sort((x, y) => (y.etapa === 'mastering') - (x.etapa === 'mastering') || String(y.creado).localeCompare(String(x.creado))).slice(0, 30);
    const box = $('mcOptions' + side); if (box) box.innerHTML = mcOptions(side);
}
function mcOptions(side) {
    const list = mc.options[side];
    if (!list.length) return '<p class="muted">Sin audios que coincidan.</p>';
    return list.map(a => `<button class="mc-option" onclick="mcPickLibrary('${side}','${a.id}')"><span><b>${esc(a.titulo || a.nombre)}</b> <small class="muted">${esc(a.artista || '')} · ${esc(stageName(a.etapa) || a.clase || '')}</small></span>
        <small class="mono muted">${esc(a.nombre)} · ${a.tecnica?.frecuencia ? Math.round(a.tecnica.frecuencia / 100) / 10 + ' kHz' : ''}${a.tecnica?.bits ? ' · ' + a.tecnica.bits + ' bit' : ''}</small></button>`).join('');
}
function mcPickLibrary(side, id) {
    const a = mc.options[side].find(x => x.id === id);
    mc[side] = {kind: 'url', url: '/api/produccion/archivo/' + id, name: a.nombre, size: a.tamano, label: a.titulo ? `${a.titulo} · ${a.nombre}` : a.nombre, detail: `${a.artista || ''} · ${stageName(a.etapa) || a.clase || ''}`};
    mc.result = null; renderGlobalProjects();
}
function mcPickFile(side, file) {
    if (!file) return;
    mc[side] = {kind: 'file', file, name: file.name, size: file.size, label: file.name, detail: 'Archivo de la compu · ' + plgSize(file.size)};
    mc.result = null; renderGlobalProjects();
}
function mcFail(error) { mc.busy = ''; const s = $('mcStatus'); if (s) s.textContent = ''; report(error); renderGlobalProjects(); }
function mcStatus(text) { mc.busy = text; const s = $('mcStatus'); if (s) s.textContent = text; }

// ── Lectura por partes ──
async function mcRange(src, start, end) {
    if (src.kind === 'file') return src.file.slice(start, end).arrayBuffer();
    const response = await fetch(src.url, {headers: {Range: `bytes=${start}-${end - 1}`}});
    if (response.status !== 206 && response.status !== 200) throw Error('No se pudo leer ' + src.name + '.');
    const data = await response.arrayBuffer();
    // Sin soporte de rangos llega el archivo entero: se recorta igual (no debería pasar con AudioTaller).
    return response.status === 206 ? data : data.slice(start, end);
}
async function mcWholeFile(src) { return src.kind === 'file' ? src.file.arrayBuffer() : (await fetch(src.url)).arrayBuffer(); }

async function mcHeader(src) {
    const head = new DataView(await mcRange(src, 0, 12));
    const tag = String.fromCharCode(...new Uint8Array(head.buffer, 0, 4)), kind = String.fromCharCode(...new Uint8Array(head.buffer, 8, 4));
    if ((tag === 'RIFF' || tag === 'RF64') && kind === 'WAVE') return mcWavHeader(src, tag === 'RF64');
    if (tag === 'FORM' && (kind === 'AIFF' || kind === 'AIFC')) return mcAiffHeader(src, kind === 'AIFC');
    return null;
}
async function mcWavHeader(src, rf64) {
    let pos = 12, fmt = null, dataSize64 = 0;
    for (let guard = 0; guard < 64 && pos + 8 <= src.size; guard++) {
        const chunk = new DataView(await mcRange(src, pos, pos + 8));
        const id = String.fromCharCode(...new Uint8Array(chunk.buffer, 0, 4)), size = chunk.getUint32(4, true);
        if (id === 'ds64') dataSize64 = Number(new DataView(await mcRange(src, pos + 8, pos + 36)).getBigUint64(8, true));
        if (id === 'fmt ') {
            const f = new DataView(await mcRange(src, pos + 8, pos + 8 + Math.min(size, 40)));
            let format = f.getUint16(0, true);
            if (format === 0xFFFE && size >= 26) format = f.getUint16(24, true);   // WAVE_FORMAT_EXTENSIBLE: el subformato
            fmt = {format, channels: f.getUint16(2, true), rate: f.getUint32(4, true), align: f.getUint16(12, true), bits: f.getUint16(14, true)};
        }
        if (id === 'data') {
            if (!fmt) throw Error('El WAV no tiene encabezado de formato.');
            const length = rf64 && size === 0xFFFFFFFF ? dataSize64 : size;
            return {...fmt, little: true, float: fmt.format === 3, start: pos + 8, frames: Math.floor(Math.min(length, src.size - pos - 8) / fmt.align)};
        }
        pos += 8 + size + (size % 2);
    }
    throw Error('No encontré el audio dentro de ' + src.name + '.');
}
async function mcAiffHeader(src, aifc) {
    let pos = 12, comm = null;
    for (let guard = 0; guard < 64 && pos + 8 <= src.size; guard++) {
        const chunk = new DataView(await mcRange(src, pos, pos + 8));
        const id = String.fromCharCode(...new Uint8Array(chunk.buffer, 0, 4)), size = chunk.getUint32(4, false);
        if (id === 'COMM') {
            const c = new DataView(await mcRange(src, pos + 8, pos + 8 + Math.min(size, 26)));
            const exponent = (c.getUint16(8, false) & 0x7FFF) - 16383, mantissa = c.getUint32(10, false);
            const comp = aifc && size >= 22 ? String.fromCharCode(c.getUint8(18), c.getUint8(19), c.getUint8(20), c.getUint8(21)) : 'NONE';
            const bits = c.getUint16(6, false), channels = c.getUint16(0, false);
            comm = {channels, bits, rate: Math.round(mantissa * Math.pow(2, exponent - 31)), little: comp === 'sowt', float: /fl32|FL32|fl64|FL64/.test(comp), comp};
            if (!['NONE', 'sowt', 'fl32', 'FL32', 'fl64', 'FL64', 'twos'].includes(comp)) throw Error('Ese AIFF está comprimido (' + comp + '). Exportalo como WAV o AIFF sin comprimir.');
            comm.align = channels * Math.ceil(bits / 8);
        }
        if (id === 'SSND') {
            if (!comm) throw Error('El AIFF no tiene encabezado de formato.');
            const offset = new DataView(await mcRange(src, pos + 8, pos + 12)).getUint32(0, false);
            const start = pos + 16 + offset;
            return {...comm, start, frames: Math.floor(Math.min(size - 8 - offset, src.size - start) / comm.align)};
        }
        pos += 8 + size + (size % 2);
    }
    throw Error('No encontré el audio dentro de ' + src.name + '.');
}
function mcSample(view, offset, bytes, float, little) {
    if (float) return bytes === 8 ? view.getFloat64(offset, little) : view.getFloat32(offset, little);
    if (bytes === 2) return view.getInt16(offset, little) / 32768;
    if (bytes === 3) {
        const b0 = view.getUint8(offset), b1 = view.getUint8(offset + 1), b2 = view.getUint8(offset + 2);
        let v = little ? (b2 << 16) | (b1 << 8) | b0 : (b0 << 16) | (b1 << 8) | b2;
        if (v & 0x800000) v -= 0x1000000;
        return v / 8388608;
    }
    if (bytes === 4) return view.getInt32(offset, little) / 2147483648;
    return (view.getUint8(offset) - 128) / 128;
}

// ── FFT y espectro promedio ──
function mcFft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const angle = -2 * Math.PI / len, wr = Math.cos(angle), wi = Math.sin(angle);
        for (let i = 0; i < n; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
                const a = i + k, b = a + len / 2;
                const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                const next = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = next;
            }
        }
    }
}
const MC_BANDS = (() => { const list = []; for (let f = 20; f <= 20000 * 1.0001; f *= Math.pow(2, 1 / 6)) list.push(f); return list; })();
async function mcAnalyze(src, label) {
    mcStatus(`Leyendo ${label}…`);
    const header = await mcHeader(src).catch(error => { throw error; });
    let rate, frames, readWindow;
    if (header) {
        if (!header.frames || !header.rate) throw Error(src.name + ' no tiene audio.');
        rate = header.rate; frames = header.frames;
        const bytes = header.align / header.channels;
        readWindow = async (at, size) => {
            const view = new DataView(await mcRange(src, header.start + at * header.align, header.start + (at + size) * header.align));
            const left = new Float64Array(size), right = new Float64Array(size);
            for (let i = 0; i < size; i++) {
                const base = i * header.align;
                left[i] = mcSample(view, base, bytes, header.float, header.little);
                right[i] = header.channels > 1 ? mcSample(view, base + bytes, bytes, header.float, header.little) : left[i];
            }
            return [left, right];
        };
    } else {
        // Formatos comprimidos: el navegador los decodifica (son archivos livianos).
        if (src.size > 400 * 1024 * 1024) throw Error(src.name + ' es muy pesado para decodificarlo: usá un WAV o AIFF.');
        const context = new (window.AudioContext || window.webkitAudioContext)();
        let buffer;
        try { buffer = await context.decodeAudioData(await mcWholeFile(src)); }
        catch { throw Error('No pude leer ' + src.name + '. Probá con WAV, AIFF, MP3, FLAC o M4A.'); }
        finally { context.close?.(); }
        rate = buffer.sampleRate; frames = buffer.length;
        const l = buffer.getChannelData(0), r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
        readWindow = async (at, size) => [Float64Array.from(l.subarray(at, at + size)), Float64Array.from(r.subarray(at, at + size))];
    }
    // Ventana de ~0,34 s (resolución fina en los subgraves) y hasta 96 ventanas repartidas en toda la canción.
    let size = 1; while (size < rate * 0.34) size <<= 1;
    if (frames < size * 2) throw Error(src.name + ' es demasiado corto para comparar.');
    const windows = Math.min(96, Math.floor(frames / size));
    const hann = new Float64Array(size).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
    const mid = new Float64Array(size / 2), side = new Float64Array(size / 2);
    let used = 0, energy = 0, peak = 0;
    for (let w = 0; w < windows; w++) {
        const at = Math.floor((frames - size) * (0.02 + 0.96 * w / Math.max(1, windows - 1)));
        const [left, right] = await readWindow(at, size);
        const reM = new Float64Array(size), reS = new Float64Array(size);
        let power = 0;
        for (let i = 0; i < size; i++) {
            const m = (left[i] + right[i]) / 2, s = (left[i] - right[i]) / 2;
            power += m * m; peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
            reM[i] = m * hann[i]; reS[i] = s * hann[i];
        }
        if (power / size < 1e-7) continue;   // silencios y colas: no cuentan
        const imM = new Float64Array(size), imS = new Float64Array(size);
        mcFft(reM, imM); mcFft(reS, imS);
        for (let k = 0; k < size / 2; k++) { mid[k] += reM[k] * reM[k] + imM[k] * imM[k]; side[k] += reS[k] * reS[k] + imS[k] * imS[k]; }
        energy += power / size; used++;
        if (w % 8 === 7) { mcStatus(`Analizando ${label}: ${Math.round((w + 1) / windows * 100)} %`); await new Promise(r => setTimeout(r, 0)); }
    }
    if (!used) throw Error(src.name + ' parece estar en silencio.');
    const hz = rate / size;
    const band = (spectrum, lo, hi) => { let sum = 0, n = 0; for (let k = Math.max(1, Math.floor(lo / hz)); k <= Math.min(size / 2 - 1, Math.ceil(hi / hz)); k++) { sum += spectrum[k]; n++; } return n ? sum / n / used : 0; };
    const edge = f => [f / Math.pow(2, 1 / 12), f * Math.pow(2, 1 / 12)];
    return {
        rate, seconds: frames / rate, used,
        rms: 10 * Math.log10(energy / used), peak: 20 * Math.log10(Math.max(peak, 1e-9)),
        mid: MC_BANDS.map(f => band(mid, ...edge(f))), side: MC_BANDS.map(f => band(side, ...edge(f))),
        regions: MC_REGIONS.map(([, lo, hi]) => ({mid: band(mid, lo, hi), side: band(side, lo, hi)})),
    };
}
async function mcRun() {
    mc.result = null;
    const a = await mcAnalyze(mc.a, 'tu master'), b = await mcAnalyze(mc.b, 'la referencia');
    mcStatus('');
    mc.result = mcCompare(a, b);
    renderGlobalProjects();
}
const mcDb = p => 10 * Math.log10(Math.max(p, 1e-14));
function mcCompare(a, b) {
    // Igual nivel: se alinean por el promedio de 250 Hz – 4 kHz, así la diferencia es de balance y no de volumen.
    const span = list => { const keys = MC_BANDS.map((f, i) => f >= 250 && f <= 4000 ? i : -1).filter(i => i >= 0); return keys.reduce((s, i) => s + mcDb(list[i]), 0) / keys.length; };
    const offset = span(a.mid) - span(b.mid);
    const nyquist = Math.min(a.rate, b.rate) / 2;
    const curveA = a.mid.map(mcDb), curveB = b.mid.map(p => mcDb(p) + offset);
    const regions = MC_REGIONS.map(([name, lo, hi], i) => {
        const valid = hi <= nyquist * 0.98;
        const diff = mcDb(a.regions[i].mid) - (mcDb(b.regions[i].mid) + offset);
        const width = (mcDb(a.regions[i].side) - mcDb(a.regions[i].mid)) - (mcDb(b.regions[i].side) - mcDb(b.regions[i].mid));
        // Más de 30 dB no es una diferencia de mezcla: una de las dos casi no tiene sonido en esa zona.
        return {name, lo, hi, diff: valid ? diff : null, width: valid ? width : null, empty: valid && Math.abs(diff) > 30};
    });
    return {a, b, offset, curveA, curveB, regions, level: a.rms - b.rms, names: [mc.a.label, mc.b.label]};
}

// ── Informe ──
const mcFmt = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1).replace('.', ',') + ' dB';
const mcHz = f => f >= 1000 ? (f / 1000).toString().replace('.', ',') + ' kHz' : Math.round(f) + ' Hz';
function mcSentence(r) {
    if (r.diff === null) return `${r.name}: una de las dos versiones no llega a esas frecuencias.`;
    if (r.empty) return `${r.name} (de ${mcHz(r.lo)} a ${mcHz(r.hi)}): ${r.diff > 0 ? 'la referencia' : 'tu master'} casi no tiene sonido en esa zona; no se puede comparar.`;
    const size = Math.abs(r.diff), more = r.diff > 0;
    if (size < 1) return `${r.name} (de ${mcHz(r.lo)} a ${mcHz(r.hi)}): parejo con la referencia.`;
    const how = size < 3 ? 'un poco' : size < 6 ? 'bastante' : 'mucho';
    return `${r.name} (de ${mcHz(r.lo)} a ${mcHz(r.hi)}): tu master tiene ${mcFmt(r.diff)} — ${how} ${more ? 'más' : 'menos'} que la referencia. Herramienta: ${MC_TOOLS[r.name]}.`;
}
function mcReport(res) {
    const W = 760, H = 240, pad = 34, lo = Math.log10(20), hi = Math.log10(20000);
    const all = [...res.curveA, ...res.curveB].filter(Number.isFinite);
    const top = Math.ceil(Math.max(...all) / 6) * 6, bottom = top - 60;
    const x = f => pad + (Math.log10(f) - lo) / (hi - lo) * (W - pad - 8);
    const y = v => 8 + (top - Math.max(bottom, Math.min(top, v))) / (top - bottom) * (H - 30);
    const path = curve => curve.map((v, i) => `${i ? 'L' : 'M'}${x(MC_BANDS[i]).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const grid = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    const max = Math.max(6, ...res.regions.map(r => Math.abs(r.empty ? 0 : r.diff ?? 0)));
    const ranked = res.regions.filter(r => r.diff !== null && !r.empty).sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff));
    return `<section class="card mc-report">
      <div class="section-head"><h2>Balance tonal a igual nivel</h2><span class="muted">${res.a.used} y ${res.b.used} momentos analizados en toda la canción</span></div>
      <svg class="mc-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Espectro promedio de los dos masters">
        ${grid.map(f => `<line x1="${x(f)}" x2="${x(f)}" y1="8" y2="${H - 22}" class="mc-gl"/><text x="${x(f)}" y="${H - 6}" class="mc-axis" text-anchor="middle">${mcHz(f)}</text>`).join('')}
        ${[0, 12, 24, 36, 48].map(d => `<line x1="${pad}" x2="${W - 8}" y1="${y(top - d)}" y2="${y(top - d)}" class="mc-gl"/>`).join('')}
        <path d="${path(res.curveB)}" class="mc-ref"/><path d="${path(res.curveA)}" class="mc-mine"/>
      </svg>
      <div class="mc-legend"><span><i class="mc-mine-dot"></i>Mi master · ${esc(res.names[0])}</span><span><i class="mc-ref-dot"></i>Referencia · ${esc(res.names[1])}</span></div>
      <div class="mc-bars">${res.regions.map(r => `<div class="mc-bar" title="${esc(mcSentence(r))}"><small>${esc(r.name)}</small>
          <div class="mc-track"><i class="${(r.empty ? 0 : r.diff ?? 0) >= 0 ? 'up' : 'down'}" style="${(r.empty ? 0 : r.diff ?? 0) >= 0 ? 'bottom' : 'top'}:50%;height:${Math.min(50, Math.abs(r.empty ? 0 : r.diff ?? 0) / max * 50)}%"></i></div>
          <b class="mono">${r.diff === null || r.empty ? '—' : mcFmt(r.diff)}</b></div>`).join('')}</div>
      <h3>Qué cambiar primero</h3>
      <ul class="mc-list">${ranked.filter(r => Math.abs(r.diff) >= 1).slice(0, 4).map(r => `<li>${esc(mcSentence(r))}</li>`).join('') || '<li>Tu master está muy parejo con la referencia en todas las bandas (menos de 1 dB de diferencia).</li>'}</ul>
      <details><summary>Todas las bandas y el ancho estéreo</summary><ul class="mc-list">${res.regions.map(r => `<li>${esc(mcSentence(r))}${r.width !== null && Math.abs(r.width) >= 2 ? ` Ancho estéreo: ${r.width > 0 ? 'más abierto' : 'más cerrado'} que la referencia (${mcFmt(r.width)} de lados).` : ''}</li>`).join('')}</ul></details>
      <p class="muted">Nivel promedio: tu master está ${mcFmt(res.level)} respecto de la referencia (RMS de los momentos analizados); pico de muestra ${mcFmt(res.a.peak).replace(' dB', ' dBFS')} contra ${mcFmt(res.b.peak).replace(' dB', ' dBFS')}.
        Para la sonoridad integrada (LUFS) y el pico verdadero usá Loudness Penalty. Escuchá siempre a igual volumen: lo más fuerte siempre parece mejor.</p>
    </section>`;
}
function mcPluginsCard() {
    const installed = plg.data?.instalados || [];
    return `<section class="card mc-plugins"><h2>Para comparar dentro del DAW</h2>
      <p class="muted">Un plugin de referencia en el master te deja saltar entre tu mezcla y la referencia al instante, a igual sonoridad, sin exportar.</p>
      <div class="mc-plugin-list">${MC_PLUGINS.map(([name, maker, pattern]) => {
          const have = installed.some(p => pattern.test(p.nombre));
          return `<div><b>${esc(name)}</b> <small class="muted">${esc(maker)}</small>${have ? ' <span class="plg-have">✓ Lo tenés instalado</span>' : ''}</div>`;
      }).join('')}</div></section>`;
}
