// Listas estándar con sugerencias (provincias, países, géneros, idiomas, tonalidades, instrumentos, distribuidoras).
// El campo sigue siendo de texto libre: sugiere mientras se escribe y, al salir del campo, corrige mayúsculas,
// acentos y abreviaturas conocidas («caba», «bs as», «eeuu», «Am»). Lo que no está en la lista se respeta tal cual.
// Uso: <input ${stdAttrs('provincia')}>  ·  varios valores separados por coma: stdAttrs('instrumento', true).
const STD = {
    provincia: ['Buenos Aires', 'Ciudad Autónoma de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
        'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis',
        'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'Tucumán'],
    pais: ['Argentina', 'Uruguay', 'Chile', 'Paraguay', 'Bolivia', 'Brasil', 'Perú', 'Ecuador', 'Colombia', 'Venezuela', 'México', 'Cuba',
        'Puerto Rico', 'República Dominicana', 'Costa Rica', 'Panamá', 'Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'España',
        'Portugal', 'Italia', 'Francia', 'Alemania', 'Reino Unido', 'Irlanda', 'Países Bajos', 'Suecia', 'Estados Unidos', 'Canadá',
        'Japón', 'Australia'],
    genero: ['Rock', 'Rock nacional', 'Pop', 'Pop alternativo', 'Pop latino', 'Indie', 'Alternativo', 'Folklore', 'Tango', 'Cumbia',
        'Cuarteto', 'Chamamé', 'Folk', 'Cantautor', 'Trap', 'Hip hop', 'R&B', 'Reggaetón', 'Urbano latino', 'Electrónica', 'House',
        'Techno', 'Ambient', 'Experimental', 'Jazz', 'Blues', 'Funk', 'Soul', 'Metal', 'Punk', 'Reggae', 'Ska', 'Bossa nova', 'Candombe',
        'Murga', 'Salsa', 'Bachata', 'Balada', 'Música clásica', 'Música de cine', 'Infantil', 'Música cristiana', 'Country', 'World music'],
    idioma: ['Español', 'Inglés', 'Portugués', 'Italiano', 'Francés', 'Alemán', 'Guaraní', 'Quechua', 'Mapudungun', 'Instrumental'],
    instrumento: ['Voz', 'Coros', 'Guitarra', 'Guitarra eléctrica', 'Guitarra acústica', 'Guitarra criolla', 'Bajo', 'Contrabajo', 'Batería',
        'Percusión', 'Piano', 'Teclados', 'Sintetizador', 'Órgano', 'Violín', 'Viola', 'Violonchelo', 'Saxo', 'Trompeta', 'Trombón',
        'Flauta', 'Clarinete', 'Bandoneón', 'Acordeón', 'Charango', 'Bombo legüero', 'Bombo', 'Redoblante', 'Toms', 'Overheads', 'Hi-hat', 'Ukelele', 'Armónica', 'Programación', 'DJ'],
    distribuidora: ['DistroKid', 'CD Baby', 'TuneCore', 'ONErpm', 'Altafonte', 'The Orchard', 'Believe', 'AWAL', 'Ditto Music', 'Amuse',
        'Symphonic', 'FUGA', 'Virgin Music', 'AMA'],
    tonalidad: [],
};
const STD_ALIAS = {
    provincia: {'caba': 'Ciudad Autónoma de Buenos Aires', 'capital federal': 'Ciudad Autónoma de Buenos Aires', 'capital': 'Ciudad Autónoma de Buenos Aires',
        'ciudad de buenos aires': 'Ciudad Autónoma de Buenos Aires', 'cdad de buenos aires': 'Ciudad Autónoma de Buenos Aires',
        'bs as': 'Buenos Aires', 'bsas': 'Buenos Aires', 'pba': 'Buenos Aires', 'provincia de buenos aires': 'Buenos Aires',
        'tierra del fuego': 'Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'tdf': 'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
        'stgo del estero': 'Santiago del Estero', 'sgo del estero': 'Santiago del Estero'},
    pais: {'arg': 'Argentina', 'ar': 'Argentina', 'rep argentina': 'Argentina', 'republica argentina': 'Argentina', 'uy': 'Uruguay',
        'br': 'Brasil', 'brazil': 'Brasil', 'mx': 'México', 'mejico': 'México', 'eeuu': 'Estados Unidos', 'ee uu': 'Estados Unidos', 'usa': 'Estados Unidos',
        'us': 'Estados Unidos', 'united states': 'Estados Unidos', 'uk': 'Reino Unido', 'inglaterra': 'Reino Unido', 'holanda': 'Países Bajos',
        'espana': 'España', 'spain': 'España', 'peru': 'Perú'},
    genero: {'hiphop': 'Hip hop', 'hip-hop': 'Hip hop', 'rap': 'Hip hop', 'rnb': 'R&B', 'r and b': 'R&B', 'reggaeton': 'Reggaetón',
        'reguetón': 'Reggaetón', 'electronica': 'Electrónica', 'electronic': 'Electrónica', 'edm': 'Electrónica', 'folclore': 'Folklore',
        'folclor': 'Folklore', 'clasica': 'Música clásica', 'clasico': 'Música clásica', 'alternative': 'Alternativo', 'indie rock': 'Indie',
        'urbano': 'Urbano latino', 'cristiana': 'Música cristiana', 'gospel': 'Música cristiana', 'bossanova': 'Bossa nova'},
    idioma: {'castellano': 'Español', 'espanol': 'Español', 'spanish': 'Español', 'english': 'Inglés', 'ingles': 'Inglés',
        'portugues': 'Portugués', 'portuguese': 'Portugués', 'sin letra': 'Instrumental', 'instrumental': 'Instrumental'},
    instrumento: {'gtr': 'Guitarra', 'guit': 'Guitarra', 'electrica': 'Guitarra eléctrica', 'acustica': 'Guitarra acústica',
        'criolla': 'Guitarra criolla', 'bateria': 'Batería', 'drums': 'Batería', 'bass': 'Bajo', 'keys': 'Teclados', 'teclado': 'Teclados',
        'synth': 'Sintetizador', 'sintetizadores': 'Sintetizador', 'cello': 'Violonchelo', 'chelo': 'Violonchelo', 'saxofon': 'Saxo',
        'saxo': 'Saxo', 'vox': 'Voz', 'vocals': 'Voz', 'canto': 'Voz', 'coro': 'Coros', 'uke': 'Ukelele'},
    distribuidora: {'distrokid': 'DistroKid', 'cdbaby': 'CD Baby', 'onerpm': 'ONErpm', 'one rpm': 'ONErpm', 'orchard': 'The Orchard', 'ama inamu': 'AMA'},
    tonalidad: {},
};
// Tonalidades: «La menor (Am)». Se reconocen «Am», «A minor», «la m», «La menor», «F#m», «Solb», etc.
(function buildKeys() {
    const notes = [['Do', 'C'], ['Do#', 'C#', 'Reb', 'Db'], ['Re', 'D'], ['Re#', 'D#', 'Mib', 'Eb'], ['Mi', 'E'], ['Fa', 'F'], ['Fa#', 'F#', 'Solb', 'Gb'],
        ['Sol', 'G'], ['Sol#', 'G#', 'Lab', 'Ab'], ['La', 'A'], ['La#', 'A#', 'Sib', 'Bb'], ['Si', 'B']];
    for (const [es, en, es2, en2] of notes) {
        for (const [mode, suffix, words] of [['mayor', '', ['mayor', 'major', 'maj']], ['menor', 'm', ['menor', 'minor', 'min', 'm']]]) {
            // Las alteraciones usan el nombre más común (Sib mayor, Fa# menor) pero aceptan el enarmónico.
            const flatFirst = es2 && (mode === 'mayor' ? ['Reb', 'Mib', 'Lab', 'Sib'].includes(es2) : ['Mib', 'Sib'].includes(es2));
            const name = `${flatFirst ? es2 : es} ${mode} (${(flatFirst ? en2 : en) + suffix})`;
            STD.tonalidad.push(name);
            for (const n of [es, en, es2, en2].filter(Boolean)) {
                for (const w of words) STD_ALIAS.tonalidad[stdKey(n + (w === 'm' ? '' : ' ') + w)] = name;
                STD_ALIAS.tonalidad[stdKey(n + ' ' + mode)] = name;
                if (mode === 'mayor') STD_ALIAS.tonalidad[stdKey(n)] = name;
            }
        }
    }
})();
// Clave de comparación: sin acentos, sin mayúsculas y sin signos (el # de las tonalidades se conserva).
function stdKey(value) {
    return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9#&]+/g, ' ').trim();
}
const stdExtra = {};   // valores ya usados en la biblioteca (sellos, localidades…), se suman a las sugerencias
function stdLearn(list, values) {
    const set = (stdExtra[list] ||= new Set());
    values.flatMap(v => String(v || '').split(',')).map(v => v.trim()).filter(Boolean).forEach(v => set.add(v));
    stdPaintList(list);
}
function stdOptions(list) {
    const known = new Set((STD[list] || []).map(stdKey));
    return [...(STD[list] || []), ...[...(stdExtra[list] || [])].filter(v => !known.has(stdKey(v)))];
}
function stdOne(list, value) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const key = stdKey(text);
    const match = stdOptions(list).find(v => stdKey(v) === key) || STD_ALIAS[list]?.[key] || STD_ALIAS[list]?.[key.replace(/ /g, '')];
    // Fuera de la lista se respeta lo escrito; si vino todo en minúsculas, solo se pone la inicial en mayúscula.
    return match || (text === text.toLowerCase() ? text.charAt(0).toUpperCase() + text.slice(1) : text);
}
// Normaliza un valor (o varios separados por coma) sin perder lo que no está en la lista.
function stdNormalize(list, value, multi) {
    if (!multi) return stdOne(list, value);
    const seen = new Set();
    return String(value || '').split(/[,;/]+/).map(v => stdOne(list, v)).filter(v => v && !seen.has(stdKey(v)) && seen.add(stdKey(v))).join(', ');
}
function stdAttrs(list, multi) { return `list="std-${list}" data-std="${list}"${multi ? ' data-std-multi="1"' : ''} autocomplete="off"`; }
function stdPaintList(list) {
    let node = document.getElementById('std-' + list);
    if (!node) { node = document.createElement('datalist'); node.id = 'std-' + list; document.body.appendChild(node); }
    node.innerHTML = stdOptions(list).map(v => `<option value="${esc(v)}"></option>`).join('');
}
// Los campos de varios valores sugieren a partir de lo que se escribe después de la última coma.
function stdMultiSuggest(input) {
    const parts = input.value.split(','), last = parts.pop().trim(), head = parts.map(p => p.trim()).filter(Boolean);
    const node = document.getElementById('std-' + input.dataset.std);
    if (!node) return;
    const prefix = head.length ? head.join(', ') + ', ' : '';
    node.innerHTML = stdOptions(input.dataset.std).filter(v => !last || stdKey(v).startsWith(stdKey(last))).slice(0, 40)
        .map(v => `<option value="${esc(prefix + v)}"></option>`).join('');
}
document.addEventListener('DOMContentLoaded', () => Object.keys(STD).forEach(stdPaintList));
if (document.readyState !== 'loading') Object.keys(STD).forEach(stdPaintList);
// Antes que cualquier onchange del campo (fase de captura): así se guarda ya normalizado.
document.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.dataset.std) return;
    const value = stdNormalize(input.dataset.std, input.value, input.dataset.stdMulti);
    if (value !== input.value) { input.value = value; input.dispatchEvent(new Event('input', {bubbles: true})); }
}, true);
document.addEventListener('input', event => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.dataset.stdMulti) stdMultiSuggest(input);
});
