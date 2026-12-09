// App usage time (opt-in, Settings → Chung): seconds per app id per local day. App ids only (never
// window titles); kept N days; stored 0600 in the state folder; never sent anywhere.

function pad(n) { return (n < 10 ? "0" : "") + n; }
function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// [[day, seconds], …] for [from, to), split at local midnights; whole seconds, zero parts dropped
function split(from, to) {
    const out = [];
    let t = from;
    while (t < to) {
        const d = new Date(t);
        const next = Math.min(to, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
        const s = Math.floor((next - t) / 1000);
        if (s > 0) out.push([dayKey(t), s]);
        t = next;
    }
    return out;
}

function cleanId(app) {
    const a = String(app || "");
    return a && !/[\x00-\x1f\x7f]/.test(a) ? a.slice(0, 128) : "";
}

// data + the time `app` was focused from `from` to `to` (at most `cap` seconds when cap > 0)
function add(data, app, from, to, cap) {
    const id = cleanId(app);
    if (!id) return data;
    const end = cap > 0 ? Math.min(to, from + cap * 1000) : to;
    const out = Object.assign({}, data);
    for (const [day, s] of split(from, end)) {
        const row = Object.assign({}, out[day] || {});
        row[id] = (row[id] || 0) + s;
        out[day] = row;
    }
    return out;
}

function prune(data, now, keepDays) {
    const n = new Date(now);
    const first = dayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - Math.max(1, keepDays) + 1).getTime());
    const out = {};
    for (const k in data) if (DAY_RE.test(k) && k >= first) out[k] = data[k];
    return out;
}

function parse(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return {}; }
    const out = {};
    if (!j || typeof j !== "object") return out;
    for (const k in j) {
        if (!DAY_RE.test(k) || !j[k] || typeof j[k] !== "object") continue;
        const row = {};
        for (const a in j[k]) {
            const v = j[k][a];
            if (typeof v === "number" && isFinite(v) && v > 0 && cleanId(a) === a) row[a] = Math.floor(v);
        }
        out[k] = row;
    }
    return out;
}

// the `n` apps used most over the last `days` days (today included): [{ app, secs, share }]
function top(data, now, days, n) {
    const sum = {};
    let total = 0;
    for (const k in prune(data, now, days))
        for (const a in data[k]) { sum[a] = (sum[a] || 0) + data[k][a]; total += data[k][a]; }
    return Object.keys(sum).sort((x, y) => sum[y] - sum[x] || (x < y ? -1 : 1)).slice(0, n)
        .map(a => ({ app: a, secs: sum[a], share: total ? sum[a] / total : 0 }));
}

function hm(secs) {
    const m = Math.floor(secs / 60);
    return { h: Math.floor(m / 60), m: m % 60 };
}

// stdin → the file, atomically, readable by the user only
function writeArgv(path) {
    // (a temp file per writer: two shells writing at once never share one — 5.66)
    return ["sh", "-c", 'umask 077; t="$1.tmp.$$"; cat > "$t" && mv -f "$t" "$1" || { rm -f "$t"; exit 1; }', "sh", path];
}

if (typeof module !== "undefined")
    module.exports = { split, add, prune, parse, top, hm, writeArgv, dayKey };
