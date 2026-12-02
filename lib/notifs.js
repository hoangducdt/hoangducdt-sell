// Per-app notification muting (no popup, no sound; history still kept).

function norm(s) {
    return String(s || "").trim().toLowerCase();
}

function isMuted(appName, list) {
    const n = norm(appName);
    if (!n || !Array.isArray(list)) return false;
    return list.some(x => norm(x) === n);
}

function toggleMuted(list, appName) {
    const cur = Array.isArray(list) ? list.slice() : [];
    const n = norm(appName);
    if (!n) return cur;
    return isMuted(appName, cur) ? cur.filter(x => norm(x) !== n) : cur.concat([String(appName).trim()]);
}

function knownApps(history, muted) {
    const seen = {};
    const out = [];
    const add = a => {
        const n = norm(a);
        if (n && !seen[n]) { seen[n] = true; out.push(String(a).trim()); }
    };
    (Array.isArray(history) ? history : []).forEach(h => add(h && h.appName));
    (Array.isArray(muted) ? muted : []).forEach(add);
    return out.sort((a, b) => norm(a).localeCompare(norm(b)));
}

// History (newest first) → [{ key, app, items, latest }] grouped by app (case-insensitive).
function groupByApp(history) {
    const map = {};
    const order = [];
    for (const h of Array.isArray(history) ? history : []) {
        const app = String((h && h.appName) || "").trim() || "Hệ thống";
        const k = norm(app);
        if (!map[k]) { map[k] = { key: k, app: app, items: [], latest: h.time || 0 }; order.push(k); }
        map[k].items.push(h);
        map[k].latest = Math.max(map[k].latest, h.time || 0);
    }
    return order.map(k => map[k]).sort((a, b) => b.latest - a.latest);
}

// Popup lifetime in ms (0 = stays until dismissed). urgency: 0 low · 1 normal · 2 critical.
// The app's own expireTimeout (> 0) wins when respectApp is on, except for critical ones.
function toastTimeout(urgency, appTimeout, cfg) {
    const c = cfg || {};
    if (urgency === 2) return Math.max(0, Number(c.critical) || 0);
    if (c.respectApp !== false && appTimeout > 0) return appTimeout;
    return urgency === 0 ? (Number(c.low) || 3000) : (Number(c.normal) || 5000);
}

const POSITIONS = ["top-right", "top-left", "top-center", "bottom-right", "bottom-left"];
function positionSpec(pos) {
    const p = POSITIONS.indexOf(pos) >= 0 ? pos : "top-right";
    const [v, h] = p.split("-");
    if (h === "center") return { top: v === "top", bottom: v === "bottom", left: false, right: false, edges: [v], from: v };
    return { top: v === "top", bottom: v === "bottom", left: h === "left", right: h === "right", edges: [v, h], from: h };
}

if (typeof module !== "undefined") module.exports = { isMuted, toggleMuted, knownApps, groupByApp, toastTimeout, POSITIONS, positionSpec };
