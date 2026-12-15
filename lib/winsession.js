// 6.32: save the open windows (app id, output, workspace) and bring them back: launch what is missing
// (by desktop entry, in QML), then move each new window of that app to its old place. Workspaces by
// name when they have one, else by index on the window's output (niri msg action …).
const WAIT = 90000;    // a pending place waits this long for its window
const APP_RE = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,127}$/;
const WS_RE = /^[^\s/\\"'`$;&|<>]{1,64}$/;
const OUT_RE = /^[A-Za-z0-9_.:-]{0,64}$/;

function _shell(app) { return /^org\.quickshell/.test(app); }

function snapshot(windows, workspaces, now) {
    const ws = {};
    for (const w of workspaces || []) ws[w.id] = w;
    const out = [];
    for (const w of windows || []) {
        const app = String(w.app_id || "");
        if (!APP_RE.test(app) || _shell(app)) continue;
        const s = ws[w.workspace_id];
        out.push({ app, title: String(w.title || "").slice(0, 200), output: s ? String(s.output || "") : "",
                   ws: s ? String(s.name || s.idx) : "", floating: w.is_floating === true });
    }
    return { version: 1, at: now, windows: out };
}

function parse(text) {
    let o;
    try { o = JSON.parse(String(text)); } catch (e) { return null; }
    if (!o || o.version !== 1 || !Array.isArray(o.windows)) return null;
    const windows = o.windows.filter(w => w && APP_RE.test(String(w.app || "")) && WS_RE.test(String(w.ws || "")) && OUT_RE.test(String(w.output || "")))
        .map(w => ({ app: w.app, title: typeof w.title === "string" ? w.title.slice(0, 200) : "", output: String(w.output || ""), ws: String(w.ws), floating: w.floating === true }));
    return { version: 1, at: Number(o.at) || 0, windows };
}

// the saved windows still to open: per app, those beyond the number already open
function plan(saved, open) {
    const have = {};
    for (const w of open || []) have[w.app_id] = (have[w.app_id] || 0) + 1;
    const out = [];
    for (const w of saved || []) {
        if (have[w.app] > 0) { have[w.app]--; continue; }
        out.push(w);
    }
    return out;
}

// a new window → { target: its pending place or null, pending: the rest (expired ones dropped) }
function assign(pending, win, now) {
    const live = (pending || []).filter(p => now - p.since <= WAIT);
    const i = live.findIndex(p => p.app === win.app_id);
    if (i < 0) return { target: null, pending: live };
    return { target: live[i], pending: live.slice(0, i).concat(live.slice(i + 1)) };
}

function moveArgvs(id, target, curOutput) {
    const out = [], sid = String(id);
    if (target.output && target.output !== curOutput && OUT_RE.test(target.output))
        out.push(["niri", "msg", "action", "move-window-to-monitor", "--id", sid, target.output]);
    if (target.ws && WS_RE.test(target.ws))
        out.push(["niri", "msg", "action", "move-window-to-workspace", "--window-id", sid, "--focus", "false", target.ws]);
    return out;
}

if (typeof module !== "undefined") module.exports = { WAIT, snapshot, parse, plan, assign, moveArgvs };
