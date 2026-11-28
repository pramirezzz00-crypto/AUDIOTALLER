// Comparación A/B sin hueco ni salto (canción y devoluciones).
// Las dos versiones suenan a la vez y solo una se escucha: cambiar es instantáneo y en el mismo punto.
// La que no se escucha se mantiene alineada a la audible; si se desfasa, se corrige solo esa (no se oye).
class ABSync {
    constructor(group) {
        this.els = [new Audio(), new Audio()];
        this.front = 0; this.timer = 0;
        this.els.forEach(el => {
            el.preload = 'auto';
            el.dataset.abGroup = group;   // la regla «un audio a la vez» deja sonar juntas a las dos del par
            el.addEventListener('play', () => { if (el === this.audio) this.follow(); });
            el.addEventListener('pause', () => { if (el === this.audio) { this.shadow.pause(); clearInterval(this.timer); } });
            el.addEventListener('seeked', () => { if (el === this.audio && this.hasShadow()) this.shadow.currentTime = el.currentTime; });
            el.addEventListener('ratechange', () => { if (el === this.audio) this.shadow.playbackRate = el.playbackRate; });
        });
    }
    get audio() { return this.els[this.front]; }
    get shadow() { return this.els[1 - this.front]; }
    hasShadow() { return !!this.shadow.dataset.url; }
    static load(el, url) {
        if ((el.dataset.url || '') === (url || '')) return false;
        el.dataset.url = url || '';
        if (url) el.src = url; else { el.removeAttribute('src'); el.load(); }
        return true;
    }
    // Carga la versión audible y, si hay, la otra en paralelo. Devuelve si cambió la audible.
    set(url, otherUrl = '') {
        const changed = ABSync.load(this.audio, url);
        ABSync.load(this.shadow, otherUrl && otherUrl !== url ? otherUrl : '');
        this.audio.muted = false; this.shadow.muted = true;
        if (!this.audio.paused) this.follow();
        return changed;
    }
    // Pasa a escuchar la otra versión sin cortar. Falso si no estaba cargada.
    swap() {
        if (!this.hasShadow() || this.shadow.readyState < 2) return false;
        const from = this.audio, to = this.shadow, playing = !from.paused;
        if (Math.abs(to.currentTime - from.currentTime) > 0.05) to.currentTime = from.currentTime;
        to.loop = from.loop; to.muted = false; from.muted = true;
        this.front = 1 - this.front;
        if (playing) { if (to.paused) to.play().catch(() => {}); this.follow(); } else from.pause();
        return true;
    }
    follow() {
        clearInterval(this.timer);
        if (!this.hasShadow()) return;
        const s = this.shadow; s.muted = true;
        s.currentTime = this.audio.currentTime;
        s.play().catch(() => {});
        this.timer = setInterval(() => {
            const a = this.audio, b = this.shadow;
            if (a.paused) { clearInterval(this.timer); b.pause(); return; }
            if (!this.hasShadow() || b.seeking || b.readyState < 2) return;
            if (b.paused) b.play().catch(() => {});
            if (Math.abs(b.currentTime - a.currentTime) > 0.03) b.currentTime = a.currentTime + 0.02;   // se adelanta lo que tarda en arrancar
        }, 250);
    }
    stop(reset) {
        clearInterval(this.timer); this.els.forEach(el => el.pause());
        if (reset) this.els.forEach(el => ABSync.load(el, ''));
    }
}
