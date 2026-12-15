// Pure reducer over niri's `niri msg --json event-stream` events.
// State is immutable: apply() returns the same object when nothing changed.

function create() {
    return { workspaces: [], windows: [], layouts: [], layoutIdx: 0, overviewOpen: false, casts: [] };
}

function _with(s, patch) {
    return Object.assign({}, s, patch);
}

// map that keeps the array itself when no element changed (nothing re-renders for an event that
// changes nothing: audit 6 R5#P7)
function _map(arr, fn) {
    let changed = false;
    const out = arr.map(x => { const y = fn(x); if (y !== x) changed = true; return y; });
    return changed ? out : arr;
}
function _same(a, b) { return a === b || JSON.stringify(a) === JSON.stringify(b); }
// s with `key` set to v — s itself when v is what is there already
function _put(s, key, v) { return v === s[key] ? s : _with(s, { [key]: v }); }

function _setFocus(windows, id) {
    return _map(windows, w => (w.is_focused === (w.id === id) ? w : Object.assign({}, w, { is_focused: w.id === id })));
}

function _obj(v) {
    return v !== null && typeof v === "object";
}

function apply(s, ev) {
    if (!_obj(ev)) return s;
    const name = Object.keys(ev)[0];
    const d = ev[name];
    if (!_obj(d)) return s;

    switch (name) {
    case "WorkspacesChanged":
        return Array.isArray(d.workspaces) ? _with(s, { workspaces: d.workspaces.filter(_obj) }) : s;

    case "WorkspaceActivated": {
        const target = s.workspaces.find(w => w.id === d.id);
        if (!target) return s;
        return _with(s, {
            workspaces: s.workspaces.map(w => {
                const n = Object.assign({}, w);
                if (w.output === target.output) n.is_active = w.id === d.id;
                if (d.focused) n.is_focused = w.id === d.id;
                return n;
            })
        });
    }

    case "WorkspaceActiveWindowChanged":
        return _put(s, "workspaces", _map(s.workspaces, w => (w.id === d.workspace_id && w.active_window_id !== d.active_window_id ? Object.assign({}, w, { active_window_id: d.active_window_id }) : w)));

    case "WorkspaceUrgencyChanged":
        return _put(s, "workspaces", _map(s.workspaces, w => (w.id === d.id && w.is_urgent !== !!d.urgent ? Object.assign({}, w, { is_urgent: !!d.urgent }) : w)));

    case "WindowsChanged":
        return Array.isArray(d.windows) ? _with(s, { windows: d.windows.filter(_obj) }) : s;

    case "WindowOpenedOrChanged": {
        const win = d.window;
        if (!_obj(win)) return s;
        let windows = s.windows.some(w => w.id === win.id) ? s.windows.map(w => (w.id === win.id ? win : w)) : s.windows.concat([win]);
        if (win.is_focused) windows = _setFocus(windows, win.id);
        return _with(s, { windows });
    }

    case "WindowLayoutsChanged": {
        if (!Array.isArray(d.changes)) return s;
        const byId = {};
        for (const c of d.changes) if (Array.isArray(c) && _obj(c[1])) byId[c[0]] = c[1];
        return _put(s, "windows", _map(s.windows, w => (byId[w.id] && !_same(w.layout, byId[w.id]) ? Object.assign({}, w, { layout: byId[w.id] }) : w)));
    }

    case "WindowClosed":
        return _with(s, { windows: s.windows.filter(w => w.id !== d.id) });

    case "WindowFocusChanged":
        return _put(s, "windows", _setFocus(s.windows, d.id));

    case "WindowFocusTimestampChanged":
        if (!_obj(d.focus_timestamp)) return s;
        return _put(s, "windows", _map(s.windows, w => (w.id === d.id && !_same(w.focus_timestamp, d.focus_timestamp) ? Object.assign({}, w, { focus_timestamp: d.focus_timestamp }) : w)));

    case "WindowUrgencyChanged":
        return _put(s, "windows", _map(s.windows, w => (w.id === d.id && w.is_urgent !== !!d.urgent ? Object.assign({}, w, { is_urgent: !!d.urgent }) : w)));

    case "KeyboardLayoutsChanged": {
        const kl = d.keyboard_layouts;
        if (!_obj(kl) || !Array.isArray(kl.names)) return s;
        return _with(s, { layouts: kl.names, layoutIdx: kl.current_idx || 0 });
    }

    case "KeyboardLayoutSwitched":
        return typeof d.idx === "number" ? _put(s, "layoutIdx", d.idx) : s;

    case "OverviewOpenedOrClosed":
        return _put(s, "overviewOpen", !!d.is_open);

    // screencasts (privacy chip): the full list, then one started/changed or stopped at a time
    case "CastsChanged":
        return Array.isArray(d.casts) ? _with(s, { casts: d.casts }) : s;
    case "CastStartedOrChanged": {
        const c = d.cast;
        if (!_obj(c)) return s;
        const rest = (s.casts || []).filter(x => x.stream_id !== c.stream_id);
        return _with(s, { casts: rest.concat([c]) });
    }
    case "CastStopped":
        return _with(s, { casts: (s.casts || []).filter(x => x.stream_id !== d.stream_id) });

    default:
        return s;
    }
}

// ScreenshotCaptured → the saved file ("" when niri only copied it); any other event → null
function screenshotPath(ev) {
    if (!_obj(ev) || !_obj(ev.ScreenshotCaptured)) return null;
    const p = ev.ScreenshotCaptured.path;
    return typeof p === "string" ? p : "";
}

function parseLine(line) {
    if (!line) return null;
    try {
        return JSON.parse(line);
    } catch (e) {
        return null;
    }
}

function workspacesFor(s, output) {
    return s.workspaces.filter(w => w.output === output).sort((a, b) => a.idx - b.idx);
}

function windowsOn(s, workspaceId) {
    return s.windows.filter(w => w.workspace_id === workspaceId);
}

// windows on an output's active workspace, left to right by column (then row); floating last
function activeWindows(s, output) {
    const ws = (s.workspaces || []).find(w => w.output === output && w.is_active);
    if (!ws) return [];
    const pos = w => (w.layout && w.layout.pos_in_scrolling_layout) || [1e9, 1e9];
    return s.windows.filter(w => w.workspace_id === ws.id)
        .sort((a, b) => pos(a)[0] - pos(b)[0] || pos(a)[1] - pos(b)[1] || a.id - b.id);
}

// 6.6 taskbar: the windows of the active workspace ("workspace", default), every workspace of this
// output ("output") or every output ("all"); by output (this one first), workspace index, column
function taskbarWindows(s, output, scope) {
    const sc = scope === "output" || scope === "all" ? scope : "workspace";
    if (sc === "workspace") return activeWindows(s, output);
    const wsById = {};
    for (const w of s.workspaces || []) wsById[w.id] = w;
    const pos = w => (w.layout && w.layout.pos_in_scrolling_layout) || [1e9, 1e9];
    const key = w => {
        const ws = wsById[w.workspace_id];
        return [ws.output === output ? "" : String(ws.output), ws.idx || 0, pos(w)[0], pos(w)[1], w.id];
    };
    const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; };
    return (s.windows || []).filter(w => { const ws = wsById[w.workspace_id]; return ws && (sc === "all" || ws.output === output); }).sort(cmp);
}

function focusedWindow(s) {
    return s.windows.find(w => w.is_focused) || null;
}

// niri has no fullscreen flag; a fullscreen tile covers its whole output.
function isFullscreen(win, output) {
    if (!win || !output || !win.layout || !Array.isArray(win.layout.tile_size)) return false;
    return win.layout.tile_size[0] >= output.width && win.layout.tile_size[1] >= output.height;
}

// Is a window covering `output` (name; `size` {width,height})? Its active workspace's active window —
// not the focused window, which may be on another screen while a video plays fullscreen here.
function fullscreenOn(s, output, size) {
    const ws = (s.workspaces || []).find(w => w.output === output && w.is_active);
    if (!ws || ws.active_window_id === null || ws.active_window_id === undefined) return false;
    return isFullscreen((s.windows || []).find(w => w.id === ws.active_window_id) || null, size);
}

function keyboardLayout(s) {
    return s.layouts[s.layoutIdx] || "";
}

// Column map (5.60): the scrolling-layout columns of a workspace, from each window's layout
// (pos_in_scrolling_layout: 1-based [column, row], null when floating; tile_size: [w, h]).
// → [{ index, size: widest tile, focused: holds the workspace's active window, windowId: top tile, count }]
function columnsOf(s, workspaceId) {
    const ws = (s.workspaces || []).find(w => w.id === workspaceId);
    const byCol = {};
    for (const w of s.windows || []) {
        const pos = w.workspace_id === workspaceId && w.layout && w.layout.pos_in_scrolling_layout;
        if (!Array.isArray(pos)) continue;
        const c = byCol[pos[0]] || (byCol[pos[0]] = { index: pos[0], size: 0, focused: false, windowId: w.id, count: 0, row: Infinity });
        c.size = Math.max(c.size, (w.layout.tile_size && w.layout.tile_size[0]) || 0);
        c.count++;
        if (ws && w.id === ws.active_window_id) c.focused = true;
        if (pos[1] < c.row) { c.row = pos[1]; c.windowId = w.id; }
    }
    return Object.keys(byCol).map(k => byCol[k]).sort((a, b) => a.index - b.index)
        .map(c => ({ index: c.index, size: c.size, focused: c.focused, windowId: c.windowId, count: c.count }));
}
// Lay columns along `length` px: widths in proportion, each at least `min`, `gap` between
function columnSpans(cols, length, min, gap) {
    const n = (cols || []).length;
    if (!n) return [];
    const free = Math.max(0, length - gap * (n - 1));
    const w = cols.map(c => Math.max(1, c.size || 1));
    const fixed = new Array(n).fill(false);
    let sizes = [];
    for (let pass = 0; pass < n; pass++) {   // columns under the minimum get it, the rest share what is left
        const left = free - fixed.reduce((t, f) => t + (f ? min : 0), 0);
        const sum = w.reduce((t, x, i) => t + (fixed[i] ? 0 : x), 0);
        sizes = w.map((x, i) => fixed[i] ? min : (sum > 0 ? left * x / sum : 0));
        const under = sizes.map((x, i) => !fixed[i] && x < min);
        if (!under.some(Boolean)) break;
        under.forEach((u, i) => { if (u) fixed[i] = true; });
    }
    let at = 0;
    return sizes.map(size => { const r = { start: at, size }; at += size + gap; return r; });
}

// Viewport (5.90): which columns of a workspace the screen shows, from each tile's
// tile_pos_in_workspace_view (x from the view's left edge; niri resends the layouts whenever the
// view scrolls) and the view's width (the screen's working area). A partly shown column counts as shown.
// → null when unknown (niri sent no view positions, no width, no columns); else
//   { first, last: shown columns as indexes into columnsOf's order (-1: none),
//     left / right: { count: columns hidden past that edge, windowId: top tile of the nearest one (-1) } }
function viewOf(s, workspaceId, viewWidth) {
    if (!(viewWidth > 0)) return null;
    // niri sends no view position for a tile it does not show (26.04: for no tiled window at all;
    // later: none outside the view, to spare the IPC). Such a column is off screen, on the side its
    // index says against the columns that have one (audit 7 R5#F1).
    const byCol = {};
    for (const w of s.windows || []) {
        const pos = w.workspace_id === workspaceId && w.layout && w.layout.pos_in_scrolling_layout;
        if (!Array.isArray(pos)) continue;
        const v = w.layout.tile_pos_in_workspace_view;
        const c = byCol[pos[0]] || (byCol[pos[0]] = { index: pos[0], x: Infinity, r: -Infinity, placed: false, windowId: w.id, row: pos[1] });
        if (pos[1] < c.row) { c.row = pos[1]; c.windowId = w.id; }
        if (!Array.isArray(v)) continue;
        c.placed = true;
        c.x = Math.min(c.x, v[0]);
        c.r = Math.max(c.r, v[0] + ((w.layout.tile_size && w.layout.tile_size[0]) || 0));
    }
    const cols = Object.keys(byCol).map(k => byCol[k]).sort((a, b) => a.index - b.index);
    const placed = cols.filter(c => c.placed);
    if (!placed.length) return null;
    const lo = placed[0].index, hi = placed[placed.length - 1].index;
    const eps = 1;
    const out = { first: -1, last: -1, left: { count: 0, windowId: -1 }, right: { count: 0, windowId: -1 } };
    cols.forEach((c, i) => {
        const left = c.placed ? c.r <= eps : c.index < lo, right = c.placed ? c.x >= viewWidth - eps : c.index > hi;
        if (left) { out.left.count++; out.left.windowId = c.windowId; }
        else if (right) { out.right.count++; if (out.right.windowId < 0) out.right.windowId = c.windowId; }
        else { if (out.first < 0) out.first = i; out.last = i; }
    });
    return out;
}
// Whether the running niri tells where tiles sit in the view: false when tiled windows exist and none
// has a position (niri 26.04), null when there is no tiled window to tell by (audit 7 R5#F1).
function viewSupported(s) {
    const tiled = (s.windows || []).filter(w => w.layout && Array.isArray(w.layout.pos_in_scrolling_layout));
    if (!tiled.length) return null;
    return tiled.some(w => Array.isArray(w.layout.tile_pos_in_workspace_view));
}

// Windows in most-recently-used order (Alt+Tab): focused first, then by focus_timestamp.
function mruWindows(windows) {
    const t = w => w.focus_timestamp ? w.focus_timestamp.secs * 1e9 + (w.focus_timestamp.nanos || 0) : -1;
    return (windows || []).slice().sort((a, b) => (b.is_focused ? 1 : 0) - (a.is_focused ? 1 : 0) || t(b) - t(a));
}

// The wait before restarting a dead event-stream after `failures` failures in a row:
// 1 s, doubling, at most 30 s (a broken socket must not spawn `niri msg` every second forever).
function restartDelay(failures) { return Math.min(30000, 1000 * Math.pow(2, Math.max(0, failures))); }

// 6.3.1: windows that just became urgent and are not focused (each one notified once per request)
function newlyUrgent(prev, cur) {
    const was = {};
    for (const w of prev || []) if (w.is_urgent) was[w.id] = true;
    return (cur || []).filter(w => w.is_urgent && !w.is_focused && !was[w.id]);
}

// "English (US)" → "EN", "Vietnamese" → "VI" (bar chip, lock screen — 6.17)
function layoutShort(name) { return String(name || "").replace(/\(.*\)/, "").trim().slice(0, 2).toUpperCase(); }

if (typeof module !== "undefined")
    module.exports = { layoutShort, newlyUrgent, taskbarWindows, columnsOf, columnSpans, viewOf, viewSupported, screenshotPath, restartDelay, activeWindows, create, apply, parseLine, workspacesFor, windowsOn, focusedWindow, keyboardLayout, isFullscreen, fullscreenOn, mruWindows };
