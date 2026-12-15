// Break reminders (6.21): config `breaks` = { eyes, stand, water } in minutes (0 = off). Counted in
// time at the computer: an idle spell (IDLE_BREAK) is a break already and starts every count again.

const KINDS = ["eyes", "stand", "water"];
const IDLE_BREAK = 300;   // s without input = a break taken

function settings(c) {
    const o = c || {};
    const out = {};
    for (const k of KINDS) { const v = Number(o[k]); out[k] = Number.isFinite(v) && v > 0 ? Math.round(v) : 0; }
    return out;
}
// kinds whose time has come (last: { kind: ms of its last reminder / break / start })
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

if (typeof module !== "undefined") module.exports = { KINDS, IDLE_BREAK, settings, due, afterBreak, afterRemind };
