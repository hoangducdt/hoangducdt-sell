// 6.45: scroll options for volume / brightness. Config audio { maxPct 100–150, stepPct 1–20,
// invertScroll, showDb, ignoredSinks: [node names] } and brightness { stepPct 1–20, minPct 1–50 }
// (the keys and the IPC step by it; nothing lowers a screen below the minimum). Quickshell's volume is on the cubic scale (wpctl's): PipeWire's linear amplitude
// is volume³, so dB = 60 · log10(volume).

function _int(v, lo, hi, d) { const n = Math.round(Number(v)); return isFinite(n) && n >= lo && n <= hi ? n : d; }
function audio(c) {
    const o = c && typeof c === "object" ? c : {};
    const ignored = [];
    for (const x of Array.isArray(o.ignoredSinks) ? o.ignoredSinks : [])
        if (typeof x === "string" && x && ignored.indexOf(x) < 0 && ignored.length < 32) ignored.push(x);
    return { max: _int(o.maxPct, 100, 150, 100) / 100, step: _int(o.stepPct, 1, 20, 5) / 100,
             invert: o.invertScroll === true, db: o.showDb === true, ignored };
}
// one notch / key press (dir ±1; `wheel`: the scroll wheel, reversed when set). Never past the
// ceiling going up, and a level already above it (set elsewhere) is not pulled back.
function stepTo(v, dir, a, wheel) {
    const d = wheel && a.invert ? -dir : dir;
    const cur = Number(v) || 0;
    const r = x => Math.round(x * 1000) / 1000;
    if (d > 0) return cur >= a.max ? r(cur) : r(Math.min(a.max, cur + a.step));
    return r(Math.max(0, cur - a.step));
}
function label(v, muted, a) {
    if (muted) return "Mute";
    if (!a.db) return Math.round(v * 100) + "%";
    if (!(v > 0)) return "-∞ dB";
    return (60 * Math.log10(v)).toFixed(1) + " dB";
}
function outputs(list, ignored) {
    return (Array.isArray(list) ? list : []).filter(n => n && (ignored || []).indexOf(n.name) < 0);
}
function bright(c) {
    const o = c && typeof c === "object" ? c : {};
    return { step: _int(o.stepPct, 1, 20, 5), min: _int(o.minPct, 1, 50, 1) };
}
function clampBright(pct, b) { return Math.round(Math.max(b.min, Math.min(100, Number(pct) || 0))); }

if (typeof module !== "undefined") module.exports = { audio, stepTo, label, outputs, bright, clampBright };
