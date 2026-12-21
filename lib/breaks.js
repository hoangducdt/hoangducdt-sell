const KINDS = ["eyes", "stand", "water"];
const IDLE_BREAK = 300;

function settings(c) {
    const o = c || {};
    const out = {};
    for (const k of KINDS) { const v = Number(o[k]); out[k] = Number.isFinite(v) && v > 0 ? Math.round(v) : 0; }
    return out;
}
function due(last, now, cfg) {
    const c = settings(cfg);
    return KINDS.filter(k => c[k] > 0 && now - ((last || {})[k] || 0) >= c[k] * 60000);
}
function afterBreak(now) {
    const out = {};
    for (const k of KINDS) out[k] = now;
    return out;
}
function afterRemind(last, kinds, now) {
    const out = Object.assign({}, last);
    for (const k of kinds) out[k] = now;
    return out;
}

const SECONDS = { eyes: 20, stand: 60, water: 15 };
function overlaySeconds(kinds, secs) {
    const o = secs || {};
    let max = 0;
    for (const k of kinds || []) {
        if (KINDS.indexOf(k) < 0) continue;
        const v = Number(o[k]);
        max = Math.max(max, Number.isFinite(v) && v > 0 ? Math.min(600, Math.round(v)) : SECONDS[k]);
    }
    return max;
}
function postpone(last, kinds, now, minutes, cfg) {
    const c = settings(cfg), out = Object.assign({}, last);
    for (const k of kinds) if (c[k] > 0) out[k] = now - (c[k] - minutes) * 60000;
    return out;
}
function countdown(s) {
    const n = Math.max(0, Math.ceil(Number(s) || 0));
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

if (typeof module !== "undefined") module.exports = { KINDS, IDLE_BREAK, SECONDS, settings, due, afterBreak, afterRemind, overlaySeconds, postpone, countdown };
