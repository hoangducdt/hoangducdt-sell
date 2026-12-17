// 6.136: window previews (docs/6.136-window-previews.md). niri has no per-window capture and gives no
// position for tiled windows, so a window gets a picture (a frame of its screen, cut to it) only when
// where it is on screen is known: floating on a shown workspace, or the shown workspace's chosen window
// nearly as big as the screen (then the whole screen). Others get a card (icon, title, workspace).

const MAX = 4;
const BIG_W = 0.85, BIG_H = 0.75;   // "nearly as big as the screen"

// (QML hands sequences over as array-likes: Array.isArray is false for them)
function _pair(v) { return v && v.length >= 2 && isFinite(v[0]) && isFinite(v[1]) ? [Number(v[0]), Number(v[1])] : null; }
function _list(v) { return v && typeof v.length === "number" ? Array.prototype.slice.call(v) : null; }
function _ts(w) { const t = w && w.focus_timestamp; return t ? (t.secs || 0) * 1e9 + (t.nanos || 0) : 0; }

// The windows of `ids` (niri window ids), the most recently used first, at most MAX
function windowsOf(ids, windows) {
    const list = _list(ids);
    if (!list) return [];
    const set = new Set(list);
    return (windows || []).filter(w => set.has(w.id)).sort((a, b) => _ts(b) - _ts(a)).slice(0, MAX);
}

// Where to cut the window's picture from: { output, x, y, w, h, whole } in the screen's logical
// pixels, or null when it is not known to be on screen
function pictureOf(win, workspaces, screens) {
    if (!win || !win.layout) return null;
    const ws = (workspaces || []).find(x => x.id === win.workspace_id);
    if (!ws || !ws.is_active) return null;
    const sc = (screens || []).find(s => s.name === ws.output);
    if (!sc || !(sc.width > 0) || !(sc.height > 0)) return null;
    const L = win.layout, pos = _pair(L.tile_pos_in_workspace_view), size = _pair(L.window_size) || _pair(L.tile_size);
    if (win.is_floating && pos && size) {
        const off = _pair(L.window_offset_in_tile) || [0, 0];
        const x1 = Math.max(0, Math.round(pos[0] + off[0])), y1 = Math.max(0, Math.round(pos[1] + off[1]));
        const x2 = Math.min(sc.width, Math.round(pos[0] + off[0] + size[0])), y2 = Math.min(sc.height, Math.round(pos[1] + off[1] + size[1]));
        return x2 > x1 && y2 > y1 ? { output: sc.name, x: x1, y: y1, w: x2 - x1, h: y2 - y1, whole: false } : null;
    }
    const tile = _pair(L.tile_size);
    if (ws.active_window_id === win.id && tile && tile[0] >= sc.width * BIG_W && tile[1] >= sc.height * BIG_H)
        return { output: sc.name, x: 0, y: 0, w: sc.width, h: sc.height, whole: true };
    return null;
}

// A w × h picture fitted in a box (never cropped), centred
function fitRect(w, h, boxW, boxH) {
    if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w: 0, h: 0, scale: 0 };
    const scale = Math.min(boxW / w, boxH / h);
    return { x: (boxW - w * scale) / 2, y: (boxH - h * scale) / 2, w: w * scale, h: h * scale, scale };
}

// The window's workspace as shown on a card: its name or number, and its screen when there are several
function wsLabel(win, workspaces, screenCount) {
    const ws = win ? (workspaces || []).find(x => x.id === win.workspace_id) : null;
    if (!ws) return "";
    const n = ws.name || String(ws.idx);
    return screenCount > 1 && ws.output ? n + " · " + ws.output : n;
}

if (typeof module !== "undefined") module.exports = { MAX, windowsOf, pictureOf, fitRect, wsLabel };
