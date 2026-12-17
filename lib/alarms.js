// Alarms (6.14): config `alarms` = [{ id, time: "HH:MM", days: [0 Sun … 6 Sat] (none = once), on, label }].
// Times are local clock times; the service checks every few seconds and after a suspend.

const LATE = 30 * 60000;
const RING_EVERY = 4000, RING_MAX = 60000;   // 6.14.1: the alarm sound again every 4 s until answered, ≤ 1 min   // an alarm missed while the machine slept still rings up to 30 min late

function _mins(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return +m[1] * 60 + +m[2];
}
function _pad(n) { return (n < 10 ? "0" : "") + n; }

function normalize(list) {
    const out = [];
    for (const a of Array.isArray(list) ? list : []) {
        if (!a || !a.id) continue;
        const m = _mins(a.time);
        if (m === null) continue;
        const days = Array.from(new Set((Array.isArray(a.days) ? a.days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))).sort();
        out.push({ id: String(a.id), time: _pad(Math.floor(m / 60)) + ":" + _pad(m % 60), days, on: a.on !== false, label: String(a.label || "") });
    }
    return out;
}

// the alarm's clock time on the day of `d` (local)
function _on(d, m) { const x = new Date(d); x.setHours(Math.floor(m / 60), m % 60, 0, 0); return x; }
function _ok(a, x) { return !a.days.length || a.days.indexOf(x.getDay()) >= 0; }

// first ring strictly after `now`
function nextFire(a, now) {
    const m = _mins(a.time);
    for (let i = 0; i < 8; i++) {
        const x = _on(new Date(now), m);
        x.setDate(x.getDate() + i);
        if (x.getTime() > now && _ok(a, x)) return x.getTime();
    }
    return null;
}
// last ring at or before `now`
function prevFire(a, now) {
    const m = _mins(a.time);
    for (let i = 0; i < 8; i++) {
        const x = _on(new Date(now), m);
        x.setDate(x.getDate() - i);
        if (x.getTime() <= now && _ok(a, x)) return x.getTime();
    }
    return null;
}

// alarms that rang in (since, now] and not more than LATE ago
function due(list, since, now) {
    return normalize(list).filter(a => {
        if (!a.on) return false;
        const p = prevFire(a, now);
        return p !== null && p > since && now - p <= LATE;
    });
}
// once alarms that rang turn off
function afterFire(list, ids) {
    return normalize(list).map(a => (ids.indexOf(a.id) >= 0 && !a.days.length ? Object.assign({}, a, { on: false }) : a));
}
function upcoming(list, now) {
    let best = null;
    for (const a of normalize(list)) {
        if (!a.on) continue;
        const t = nextFire(a, now);
        if (t !== null && (!best || t < best.at)) best = { id: a.id, at: t };
    }
    return best;
}

// still ringing? (since = when the last ring started; 0 = none)
function ringing(since, now) { return since > 0 && now - since < RING_MAX; }

if (typeof module !== "undefined") module.exports = { RING_EVERY, RING_MAX, ringing, LATE, normalize, nextFire, prevFire, due, afterFire, upcoming };
