const MODES = ["off", "notch", "island"];
function normalize(m) { return MODES.indexOf(m) >= 0 ? m : "off"; }

function shapeOf(mode, o) {
    const m = normalize(mode);
    if (m === "off" || !o || o.vertical || o.framed || !o.separate) return "";
    return m === "notch" ? "attached" : "pill";
}
function active(mode, o) { return shapeOf(mode, o) !== ""; }

const KINDS = {
    record: { prio: 3, ms: 3000 },
    notif: { prio: 2, ms: 4500 },
    charge: { prio: 1, ms: 2500 },
    track: { prio: 1, ms: 3500 }
};
const MAX_QUEUE = 4;
function empty() { return { cur: null, until: 0, queue: [] }; }
function _prio(x) { return x && KINDS[x.kind] ? KINDS[x.kind].prio : 0; }
function push(st, item, now) {
    if (!item || !KINDS[item.kind]) return st;
    const it = Object.assign({}, item, { at: now });
    const q = st.queue.filter(x => x.key !== it.key).concat([it]).sort((a, b) => _prio(b) - _prio(a) || a.at - b.at).slice(0, MAX_QUEUE);
    return { cur: st.cur, until: st.until, queue: q };
}
function step(st, now) {
    const head = st.queue[0] || null;
    if (st.cur && head && head.key === st.cur.key)
        return { cur: head, until: now + KINDS[head.kind].ms, queue: st.queue.slice(1) };
    if (st.cur && now < st.until && !(head && _prio(head) > _prio(st.cur))) return st;
    if (!head) return st.cur ? { cur: null, until: 0, queue: [] } : st;
    return { cur: head, until: now + KINDS[head.kind].ms, queue: st.queue.slice(1) };
}

function trackItem(title, artist, app) {
    if (!title) return null;
    return { kind: "track", key: "track", icon: "music_note", title: String(title), sub: String(artist || ""), app: String(app || "") };
}
function chargeItem(charging, pct) {
    return { kind: "charge", key: "charge", icon: charging ? "battery_charging_full" : "battery_std",
             title: charging ? "Đang sạc" : "Đã rút sạc", sub: Number.isFinite(pct) ? Math.round(pct) + "%" : "" };
}
function recordItem(on) {
    return { kind: "record", key: "record", icon: on ? "radio_button_checked" : "stop_circle",
             title: on ? "Đang ghi màn hình" : "Đã dừng ghi màn hình", sub: "" };
}
function _plain(t) {
    let out = "", inTag = false;
    for (const ch of t) {
        if (ch === "<") inTag = true;
        else if (ch === ">") inTag = false;
        else if (!inTag) out += ch;
    }
    return out;
}
function notifItem(id, app, summary, body, icon) {
    return { kind: "notif", key: "notif:" + id, icon: "notifications", image: String(icon || ""),
             title: String(summary || app || ""), sub: _plain(String(summary ? (body || app || "") : body || "").split("\n")[0]).slice(0, 160) };
}

if (typeof module !== "undefined") module.exports = { MODES, normalize, shapeOf, active, KINDS, MAX_QUEUE, empty, push, step, trackItem, chargeItem, recordItem, notifItem };
