// Dock model: pinned apps + running windows grouped by app_id.

function _ts(win) {
    const t = win.focus_timestamp;
    return t ? t.secs * 1e9 + (t.nanos || 0) : 0;
}

// opts.installed(appId): a pinned app with no desktop entry (not installed — e.g. the default
// pins on a machine without Firefox) and no window open is left out, never a dead icon (R4#11)
function buildItems(pinned, windows, opts) {
    const showRunning = !opts || opts.showRunning !== false;
    const installed = opts && opts.installed;
    const items = [];
    const byKey = {};
    for (const id of pinned) {
        const it = { appId: id, kind: "app", pinned: true, windows: [], focused: false, urgent: false };
        byKey[id.toLowerCase()] = it;
        items.push(it);
    }
    for (const win of windows) {
        if (!win.app_id) continue;
        const key = win.app_id.toLowerCase();
        let it = byKey[key];
        if (!it) {
            if (!showRunning) continue;
            it = { appId: win.app_id, kind: "app", pinned: false, windows: [], focused: false, urgent: false };
            byKey[key] = it;
            items.push(it);
        }
        it.windows.push(win);
        if (win.is_focused) it.focused = true;
        if (win.is_urgent) it.urgent = true;   // 6.3: the icon asks for attention
    }
    for (const it of items) it.windows.sort((a, b) => _ts(b) - _ts(a));
    return installed ? items.filter(it => !it.pinned || it.windows.length || installed(it.appId)) : items;
}

// Window id to focus when the item is clicked: an urgent one not focused yet (6.3), else cycles if
// one of its windows is focused.
function pickWindow(item, focusedId) {
    const ws = item.windows;
    if (ws.length === 0) return null;
    const urgent = ws.find(w => w.is_urgent && w.id !== focusedId);
    if (urgent) return urgent.id;
    const i = ws.findIndex(w => w.id === focusedId);
    return i < 0 ? ws[0].id : ws[(i + 1) % ws.length].id;
}

function togglePin(pinned, appId) {
    const k = appId.toLowerCase();
    return pinned.some(p => p.toLowerCase() === k) ? pinned.filter(p => p.toLowerCase() !== k) : pinned.concat([appId]);
}

// Which windows the dock counts: every window, those on this output, or the active workspace.
function scopeWindows(windows, workspaces, scope, output) {
    if (scope !== "output" && scope !== "workspace") return windows.slice();
    const ok = {};
    for (const w of workspaces || []) {
        if (w.output !== output) continue;
        if (scope === "workspace" && !w.is_active) continue;
        ok[w.id] = true;
    }
    return windows.filter(w => ok[w.workspace_id]);
}

// dock.position, but never on the bar's edge (Settings blocks it; a hand-edited config falls
// back to the opposite edge)
const EDGES = ["top", "bottom", "left", "right"];
const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };
function dockEdge(pos, barEdge, barOn) {
    const e = EDGES.indexOf(pos) >= 0 ? pos : "bottom";
    return barOn && e === barEdge ? OPPOSITE[e] : e;
}

// Reorder by drag and drop: `appId` dropped at index `to` among the pinned apps.
function movePinned(pinned, appId, to) {
    const list = (pinned || []).slice();
    const i = list.indexOf(appId);
    if (i < 0) return list;
    list.splice(i, 1);
    list.splice(Math.max(0, Math.min(list.length, Math.round(to))), 0, appId);
    return list;
}

// Drag and drop in Settings: `appId` dropped into slot `slot` (0 = before the first chip,
// length = after the last; counted before the move, as lib/barmods.js insertIndex gives it).
function dropPinned(pinned, appId, slot) {
    const list = pinned || [];
    const from = list.indexOf(appId);
    if (from < 0) return list.slice();
    return movePinned(list, appId, from < slot ? slot - 1 : slot);
}

// Pin a new app (at the end); an app already pinned or an empty id leaves the list as it is.
function addPinned(pinned, appId) {
    const list = (pinned || []).slice();
    if (appId && list.indexOf(appId) < 0) list.push(appId);
    return list;
}

// Move the bar ("bar") or the dock ("dock") to `edge`; landing on the other's edge swaps them.
function placeEdges(which, edge, barEdge, dockEdge) {
    const out = { bar: barEdge, dock: dockEdge };
    const other = which === "bar" ? "dock" : "bar";
    if (out[other] === edge) out[other] = out[which];
    out[which] = edge;
    return out;
}

// dock.style → shape. auto follows the theme (floating without the screen frame, attached with
// it); attached = stuck to the edge with concave ears; flat = stuck, square; glass = floating,
// see-through with a border; compact = floating, smaller icons.
const STYLES = ["auto", "floating", "attached", "flat", "glass", "compact"];
function dockLook(style, frameOn) {
    const s = STYLES.indexOf(style) >= 0 ? style : "auto";
    // (no opacity of its own: the dock is as see-through as the bar and the panels — Appearance →
    // Độ trong suốt; glass only draws a brighter border)
    const base = { floating: true, square: false, border: 0.12, scale: 1 };
    switch (s) {
    case "auto": return Object.assign(base, { floating: !frameOn });
    case "attached": return Object.assign(base, { floating: false });
    case "flat": return Object.assign(base, { floating: false, square: true, border: 0 });
    case "glass": return Object.assign(base, { border: 0.3 });
    case "compact": return Object.assign(base, { scale: 0.8 });
    default: return base;
    }
}

// Space a dock that doesn't hide takes from its edge: the dock as drawn (DockItem = icon + 16,
// the row + 4) plus the gap a floating dock keeps from the edge.
function dockReserve(iconSize, look, gap) {
    return Math.round(iconSize * look.scale) + 20 + (look.floating ? gap : 0);
}

// 6.86.1: the dock's own buttons around the apps: the launcher first (dock.launcherButton), the
// trash last (dock.trashButton; `count` = items in it). Never pinned, no window: not dragged, no
// running dot. appId "sell:…" can't clash with a real app id (no ':' in one).
function _button(kind, extra) {
    return Object.assign({ appId: "sell:" + kind, kind: kind, pinned: false, windows: [], focused: false, urgent: false }, extra || {});
}
function withButtons(items, opts) {
    const o = opts || {};
    const out = (items || []).slice();
    if (o.launcher) out.unshift(_button("launcher"));
    if (o.trash) out.push(_button("trash", { count: Math.max(0, Math.floor(Number(o.trashCount) || 0)) }));
    return out;
}

// 6.86.2: at most `max` cells (0 = no limit): the apps past the room go into one "…" button
// (kind "overflow", `items` = those apps) placed after the last app shown; the dock's own buttons
// always stay. It says when a hidden app is focused or asks for attention.
function withOverflow(items, max) {
    const list = (items || []).slice();
    const m = Math.floor(Number(max) || 0);
    if (m <= 0 || list.length <= m) return list;
    const apps = list.filter(i => (i.kind || "app") !== "launcher" && i.kind !== "trash");
    const lead = list.filter(i => i.kind === "launcher");
    const tail = list.filter(i => i.kind === "trash");
    const room = Math.max(1, m - lead.length - tail.length - 1);
    const hidden = apps.slice(room);
    if (!hidden.length) return list;
    const more = _button("overflow", { items: hidden, focused: hidden.some(i => i.focused), urgent: hidden.some(i => i.urgent) });
    return lead.concat(apps.slice(0, room), [more], tail);
}

// How many dock cells (`cell` + the 2 px spacing) fit in 90% of the screen's length.
function fitCount(screenLen, cell) {
    const n = Math.floor((screenLen * 0.9 - 12) / (cell + 2));
    return Math.max(0, n);
}

if (typeof module !== "undefined") module.exports = { withOverflow, fitCount, withButtons, dockReserve, buildItems, pickWindow, togglePin, scopeWindows, dockEdge, dockLook, placeEdges, movePinned, dropPinned, addPinned, STYLES, EDGES };
