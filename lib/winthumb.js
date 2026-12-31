const MAX = 4;
const BIG_W = 0.85, BIG_H = 0.75;

function _pair(v) { return v && v.length >= 2 && isFinite(v[0]) && isFinite(v[1]) ? [Number(v[0]), Number(v[1])] : null; }
function _list(v) { return v && typeof v.length === "number" ? Array.prototype.slice.call(v) : null; }
function _ts(w) { const t = w && w.focus_timestamp; return t ? (t.secs || 0) * 1e9 + (t.nanos || 0) : 0; }

function windowsOf(ids, windows) {
    const list = _list(ids);
    if (!list) return [];
    const set = new Set(list);
    return (windows || []).filter(w => set.has(w.id)).sort((a, b) => _ts(b) - _ts(a)).slice(0, MAX);
}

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

const SHOT_SH = 'out=$(grim -T "$1" -s "$2" -t jpeg - 2>/dev/null | base64 -w0); [ -n "$out" ] && printf "data:image/jpeg;base64,%s" "$out"';
function shotArgv(win, boxW, boxH, dpr) {
    const size = _pair(win && win.layout && win.layout.window_size);
    if (!size || !Number.isInteger(win.id) || win.id < 0 || !(size[0] > 0) || !(size[1] > 0) || !(boxW > 0) || !(boxH > 0)) return [];
    const scale = Math.min(1, boxW * (dpr || 1) / size[0], boxH * (dpr || 1) / size[1]);
    return ["sh", "-c", SHOT_SH, "sh", String(win.id), String(Math.max(0.02, Number(scale.toFixed(4))))];
}

function fitRect(w, h, boxW, boxH) {
    if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w: 0, h: 0, scale: 0 };
    const scale = Math.min(boxW / w, boxH / h);
    return { x: (boxW - w * scale) / 2, y: (boxH - h * scale) / 2, w: w * scale, h: h * scale, scale };
}

function wsLabel(win, workspaces, screenCount) {
    const ws = win ? (workspaces || []).find(x => x.id === win.workspace_id) : null;
    if (!ws) return "";
    const n = ws.name || String(ws.idx);
    return screenCount > 1 && ws.output ? n + " · " + ws.output : n;
}

if (typeof module !== "undefined") module.exports = { MAX, windowsOf, pictureOf, shotArgv, fitRect, wsLabel };
