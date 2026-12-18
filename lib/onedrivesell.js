// 6.159.8.1: Sell's own OneDrive (the daemon `sell-onedrive mount`, docs/6.159-onedrive-daemon.md) in the
// shell: the control socket's JSON lines (protocol: docs/6.159.7-onedrive-ipc.md) turned into what the
// Settings section and the bar chip show. services/OneDriveSell.qml.

const SOCKET = "/hoangducdt/onedrive.sock";   // under $XDG_RUNTIME_DIR

// one request line
function request(cmd, path, id) {
    const r = { cmd: String(cmd) };
    if (id !== undefined && id !== null) r.id = id;
    if (path) r.path = String(path);
    return JSON.stringify(r) + "\n";
}

// a line from the socket → object, or null
function parseLine(line) {
    try {
        const o = JSON.parse(String(line));
        return o && typeof o === "object" ? o : null;
    } catch (e) {
        return null;
    }
}

// the daemon's states → icon + label (Vietnamese source string, for I18n.tr)
const STATES = {
    "ok": { icon: "cloud_done", label: "Đã đồng bộ" },
    "syncing": { icon: "cloud_sync", label: "Đang đồng bộ" },
    "offline": { icon: "cloud_off", label: "Ngoại tuyến — tệp có trên máy vẫn dùng được" },
    "need-login": { icon: "account_circle_off", label: "Cần đăng nhập lại" },
    "paused": { icon: "pause_circle", label: "Đã tạm dừng" },
    "error": { icon: "error", label: "Lỗi" },
    "": { icon: "cloud_off", label: "Daemon không chạy" },
};
function stateInfo(state) { return STATES[state] || STATES["error"]; }

// bytes → "1.5 GiB"
function size(n) {
    n = Number(n) || 0;
    const u = ["B", "KiB", "MiB", "GiB", "TiB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + " " + u[i];
}

// quota → { pct 0..1, used, total } (pct 0 when unknown)
function usage(quota) {
    const t = Number(quota && quota.total) || 0, u = Number(quota && quota.used) || 0;
    return { pct: t > 0 ? Math.min(1, u / t) : 0, used: u, total: t };
}

// a fresh model from a status result
function fromStatus(s) {
    s = s || {};
    const tr = {};
    for (const t of s.transfers || []) if (t && t.path) tr[t.path] = t;
    const q = s.queue || {};
    return {
        state: s.state || "", error: s.error || "", paused: !!s.paused, mount: s.mount || "", owner: s.owner || "",
        quota: usage(s.quota), lastSync: s.lastSync || "", transfers: tr, failed: s.failed || [],
        deletesHeld: Number(s.deletesHeld) || 0,
        queued: Object.keys(q).reduce((a, k) => a + (Number(q[k]) || 0), 0), queue: q,
    };
}

// an event applied to a model (a new model: QML sees the change)
function applyEvent(m, ev) {
    if (!m || !ev || !ev.event) return m;
    const n = Object.assign({}, m);
    switch (ev.event) {
    case "state":
        n.state = ev.state || "";
        n.error = ev.error || "";
        n.paused = n.state === "paused";
        break;
    case "transfer": {
        const t = Object.assign({}, m.transfers);
        if (Number(ev.done) >= Number(ev.total)) delete t[ev.path];
        else t[ev.path] = { path: ev.path, kind: ev.kind, done: Number(ev.done), total: Number(ev.total) };
        n.transfers = t;
        break;
    }
    default:
        return m;
    }
    return n;
}

// transfers in progress, as a list for a Repeater: { path, name, kind, done, total, pct }
function transferList(m) {
    return Object.keys((m && m.transfers) || {}).sort().map(p => {
        const t = m.transfers[p];
        return { path: p, name: p.split("/").pop(), kind: t.kind, done: t.done, total: t.total,
                 pct: t.total > 0 ? Math.min(1, t.done / t.total) : 0 };
    });
}

// the chip shows when something needs the user or something is moving
function attention(m) {
    if (!m || !m.state) return false;
    return m.state === "need-login" || m.state === "error" || m.deletesHeld > 0 || (m.failed || []).length > 0
        || Object.keys(m.transfers || {}).length > 0;
}

// a path under the mount (pin / free only act there)
function underMount(path, mount) {
    if (!path || !mount) return false;
    const m = String(mount).replace(/\/+$/, "");
    return String(path) === m || String(path).startsWith(m + "/");
}

if (typeof module !== "undefined") module.exports = { SOCKET, request, parseLine, STATES, stateInfo, size, usage, fromStatus, applyEvent, transferList, attention, underMount };
