const SAMPLE_SH = 'read -r b < /proc/sys/kernel/random/boot_id && echo "boot $b"; for d in /sys/class/net/*/device; do i=${d%/device}; ' +
    '{ read -r n < "$i/ifindex" && read -r r < "$i/statistics/rx_bytes" && read -r t < "$i/statistics/tx_bytes"; } 2>/dev/null && echo "$n ${i##*/} $r $t"; done; :';
const EVERY = 300000, WRITE_MS = 900000, WRITE_BYTES = 256e6, MONTHS = 13, EPOCH = 1577836800000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n) { return (n < 10 ? "0" : "") + n; }
function dayKey(t) { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function monthKey(t) { return dayKey(t).slice(0, 7); }
function empty() { return { days: {}, last: null, warned: null }; }

function parseSample(text) {
    let boot = "";
    const ifs = {};
    for (const l of String(text || "").split("\n")) {
        const w = l.trim().split(/\s+/);
        if (w[0] === "boot" && w[1]) boot = w[1];
        else if (w.length === 4 && /^\d+$/.test(w[0]) && /^\d+$/.test(w[2]) && /^\d+$/.test(w[3])) ifs[w[0]] = { name: w[1], rx: Number(w[2]), tx: Number(w[3]) };
    }
    return boot ? { boot, ifs } : null;
}

function apply(state, sample, now, skip) {
    if (!sample || now < EPOCH) return { state, added: 0 };
    const last = state.last, same = !!last && last.boot === sample.boot;
    const seen = same ? Object.assign({}, last.ifs) : {};
    const day = dayKey(now), row = Object.assign({}, state.days[day] || {});
    let added = 0;
    for (const i in sample.ifs) {
        const c = sample.ifs[i], p = seen[i];
        seen[i] = [c.rx, c.tx];
        if (!last || (skip || []).indexOf(c.name) >= 0) continue;
        const on = !!p && c.rx >= p[0] && c.tx >= p[1];
        const rx = on ? c.rx - p[0] : c.rx, tx = on ? c.tx - p[1] : c.tx;
        if (!(rx + tx > 0)) continue;
        const was = row[c.name] || [0, 0];
        row[c.name] = [was[0] + rx, was[1] + tx];
        added += rx + tx;
    }
    const days = added ? prune(Object.assign({}, state.days, { [day]: row }), now) : state.days;
    return { state: { days, last: { boot: sample.boot, ifs: seen }, warned: state.warned }, added };
}

function prune(days, now) {
    const d = new Date(now), first = dayKey(new Date(d.getFullYear(), d.getMonth() - MONTHS + 1, 1).getTime());
    const out = {};
    for (const k in days) if (k >= first) out[k] = days[k];
    return out;
}

function _pair(v) { return Array.isArray(v) && v.length === 2 && v.every(n => typeof n === "number" && isFinite(n) && n >= 0); }
function parse(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return empty(); }
    const out = empty();
    if (!j || typeof j !== "object") return out;
    for (const k in j.days || {}) {
        if (!DAY_RE.test(k) || !j.days[k]) continue;
        const row = {};
        for (const n in j.days[k]) if (_pair(j.days[k][n])) row[n] = j.days[k][n];
        out.days[k] = row;
    }
    if (j.last && typeof j.last.boot === "string" && j.last.ifs) {
        out.last = { boot: j.last.boot, ifs: {} };
        for (const i in j.last.ifs) if (_pair(j.last.ifs[i])) out.last.ifs[i] = j.last.ifs[i];
    }
    if (j.warned && typeof j.warned.month === "string") out.warned = { month: j.warned.month, pct: Number(j.warned.pct) || 0, limit: Number(j.warned.limit) || 0 };
    return out;
}

function totals(days, prefix) {
    let rx = 0, tx = 0;
    for (const k in days) if (k.indexOf(prefix) === 0) for (const n in days[k]) { rx += days[k][n][0]; tx += days[k][n][1]; }
    return { rx, tx };
}

function recent(days, now, n) {
    const d = new Date(now), out = [];
    for (let i = n - 1; i >= 0; i--) {
        const day = dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime());
        out.push(Object.assign({ day }, totals(days, day)));
    }
    return out;
}

function limitStep(warned, month, bytes, limitGB) {
    if (!(limitGB > 0)) return { warned, level: 0 };
    const pct = bytes / (limitGB * 1e9) * 100, now = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
    const was = warned && warned.month === month && warned.limit === limitGB ? warned.pct : 0;
    return now > was ? { warned: { month, pct: now, limit: limitGB }, level: now } : { warned, level: 0 };
}

function nextDelay(now) {
    const d = new Date(now), midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const left = midnight - 1000 - now;
    return left > 0 ? Math.max(1000, Math.min(EVERY, left)) : 2000;
}

function due(bytes, ms) { return bytes > 0 && (ms >= WRITE_MS || bytes >= WRITE_BYTES); }

function human(n) {
    const u = ["B", "kB", "MB", "GB", "TB"];
    let v = Number(n) || 0, i = 0;
    while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
    return (i === 0 || v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + " " + u[i];
}

if (typeof module !== "undefined") module.exports = { SAMPLE_SH, dayKey, monthKey, empty, parseSample, apply, prune, parse, totals, recent, limitStep, nextDelay, due, human };
