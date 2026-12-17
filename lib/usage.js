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

// ── 6.70: per-day limits (usage.limits = { app_id: minutes }) ──
function cleanLimits(o) {
    const out = {};
    if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    for (const a in o) {
        const v = o[a];
        if (!a || cleanId(a) !== a || typeof v !== "number" || !isFinite(v) || v < 1) continue;
        out[a] = Math.min(1440, Math.floor(v));
    }
    return out;
}

// seconds `app` was used today: the stored total plus the span still running (run = { app, since }),
// counted from midnight if it began earlier
function usedToday(data, now, app, run) {
    if (!app) return 0;
    const day = dayKey(now);
    let s = (data && data[day] && data[day][app]) || 0;
    if (run && run.app === app && run.since > 0 && now > run.since)
        for (const [d, secs] of split(run.since, now)) if (d === day) s += secs;
    return s;
}

// where `app` stands against its limit: { state: "none" | "ok" | "warn" (≤ 5 min left) | "over", left (s),
// limit (min) }; today = { extra: { app: minutes granted today }, skipped: { app: true } }
const WARN_SECS = 300;
function limitCheck(limits, app, used, today) {
    const lim = app && limits ? limits[app] || 0 : 0;
    const t = today || {};
    if (!lim || (t.skipped && t.skipped[app])) return { state: "none", left: 0, limit: 0 };
    const left = Math.max(0, (lim + ((t.extra && t.extra[app]) || 0)) * 60 - used);
    return { state: left <= 0 ? "over" : left <= WARN_SECS ? "warn" : "ok", left, limit: lim };
}

// which app the cover blocks: o = { app: focused app ("" while nothing is focused — the cover itself has the
// keyboard then), over: that app is past its limit }. Held through "nothing focused"; another app (or the
// same one no longer over: extra minutes, skipped) lets go.
function holdStep(hold, o) {
    if (o.app && o.over) return o.app;
    return o.app ? "" : hold;
}

// Settings' editor (6.70.1): one app's limit set (minutes > 0) or removed, the rest cleaned
function setLimit(limits, app, mins) {
    const out = cleanLimits(limits);
    if (!app || cleanId(app) !== app) return out;
    if (mins > 0) out[app] = Math.min(1440, Math.floor(mins));
    else delete out[app];
    return out;
}
// − / +: 5 minutes under half an hour, 15 above; 5 min … 24 h
function stepMinutes(m, d) {
    const n = d > 0 ? m + (m < 30 ? 5 : 15) : m - (m <= 30 ? 5 : 15);
    return Math.max(5, Math.min(1440, n));
}

// stdin → the file, atomically, readable by the user only
function writeArgv(path) {
    // (a temp file per writer: two shells writing at once never share one — 5.66)
    return ["sh", "-c", 'umask 077; t="$1.tmp.$$"; cat > "$t" && mv -f "$t" "$1" || { rm -f "$t"; exit 1; }', "sh", path];
}

if (typeof module !== "undefined")
    module.exports = { split, add, prune, parse, top, hm, writeArgv, dayKey, cleanLimits, usedToday, limitCheck, holdStep, setLimit, stepMinutes };
