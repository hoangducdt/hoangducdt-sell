const KINDS = ["arrow", "box", "pen", "text", "blur", "crop"];
const COLORS = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#ffffff", "#000000"];
const WIDTHS = [3, 6, 12];
const MIN_DRAG = 4;

function _num(v) { return Math.round(Number(v) * 10) / 10; }

function begin(kind, p, style) {
    const s = style || {};
    const d = { kind, color: s.color || COLORS[0], width: s.width || WIDTHS[0], x1: _num(p.x), y1: _num(p.y), x2: _num(p.x), y2: _num(p.y) };
    if (kind === "pen") d.points = [_num(p.x), _num(p.y)];
    return d;
}
function drag(d, p) {
    const o = Object.assign({}, d, { x2: _num(p.x), y2: _num(p.y) });
    if (d.kind === "pen") {
        const n = d.points.length, lx = d.points[n - 2], ly = d.points[n - 1];
        o.points = Math.hypot(p.x - lx, p.y - ly) < 1.5 ? d.points : d.points.concat([_num(p.x), _num(p.y)]);
    }
    return o;
}
function finish(d) {
    if (!d) return null;
    if (d.kind === "pen") {
        if (d.points.length < 4) return null;
        return { kind: "pen", color: d.color, width: d.width, points: d.points };
    }
    if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < MIN_DRAG) return null;
    if ((d.kind === "blur" || d.kind === "crop") && (Math.abs(d.x2 - d.x1) < MIN_DRAG || Math.abs(d.y2 - d.y1) < MIN_DRAG)) return null;
    return { kind: d.kind, color: d.color, width: d.width, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 };
}
function textShape(p, text, style) {
    const t = String(text || "").trim();
    if (!t) return null;
    const s = style || {};
    return { kind: "text", color: s.color || COLORS[0], width: s.width || WIDTHS[0], x1: _num(p.x), y1: _num(p.y), text: t, size: s.size || textSize(s.width || WIDTHS[0]) };
}
function textSize(width) { return width >= 12 ? 64 : width >= 6 ? 40 : 28; }

function styleFor(color, widthIdx, scale) {
    const i = Math.max(0, Math.min(WIDTHS.length - 1, Math.round(_num(widthIdx))));
    const k = scale > 0 ? 1 / scale : 1;
    return { color: color || COLORS[0], width: WIDTHS[i] * k, size: textSize(WIDTHS[i]) * k };
}

function history() { return { shapes: [], undone: [] }; }
function add(h, shape) { return shape ? { shapes: h.shapes.concat([shape]), undone: [] } : h; }
function canUndo(h) { return h.shapes.length > 0; }
function canRedo(h) { return h.undone.length > 0; }
function undo(h) {
    if (!canUndo(h)) return h;
    return { shapes: h.shapes.slice(0, -1), undone: h.undone.concat([h.shapes[h.shapes.length - 1]]) };
}
function redo(h) {
    if (!canRedo(h)) return h;
    return { shapes: h.shapes.concat([h.undone[h.undone.length - 1]]), undone: h.undone.slice(0, -1) };
}

function rectOf(s, w, h) {
    const cl = (v, hi) => Math.max(0, Math.min(hi, Math.round(Number(v) || 0)));
    const x1 = cl(Math.min(s.x1, s.x2), w), y1 = cl(Math.min(s.y1, s.y2), h);
    const x2 = cl(Math.max(s.x1, s.x2), w), y2 = cl(Math.max(s.y1, s.y2), h);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
function cropOf(hist, w, h) {
    for (let i = hist.shapes.length - 1; i >= 0; i--) {
        if (hist.shapes[i].kind !== "crop") continue;
        const r = rectOf(hist.shapes[i], w, h);
        if (r.w >= MIN_DRAG && r.h >= MIN_DRAG) return r;
        break;
    }
    return { x: 0, y: 0, w: Math.round(w), h: Math.round(h) };
}
function isCropped(r, w, h) { return r.x > 0 || r.y > 0 || r.w < Math.round(w) || r.h < Math.round(h); }
function pixelGrid(w, h) {
    const cell = Math.max(8, Math.round(Math.max(w, h) / 24));
    return { cell, w: Math.max(1, Math.ceil(w / cell)), h: Math.max(1, Math.ceil(h / cell)) };
}

function arrowHead(x1, y1, x2, y2, width) {
    const len = Math.max(14, width * 4.5), a = Math.atan2(y2 - y1, x2 - x1), spread = Math.PI / 7;
    return [{ x: x2 - len * Math.cos(a - spread), y: y2 - len * Math.sin(a - spread) },
            { x: x2 - len * Math.cos(a + spread), y: y2 - len * Math.sin(a + spread) }];
}

function fit(imgW, imgH, areaW, areaH) {
    const scale = Math.min(1, areaW / Math.max(1, imgW), areaH / Math.max(1, imgH));
    const w = Math.round(imgW * scale), h = Math.round(imgH * scale);
    return { scale, x: Math.round((areaW - w) / 2), y: Math.round((areaH - h) / 2), w, h };
}
function toImage(f, p) { return { x: _num((p.x - f.x) / f.scale), y: _num((p.y - f.y) / f.scale) }; }

function outName(path) {
    const p = String(path);
    const slash = p.lastIndexOf("/"), dot = p.lastIndexOf(".");
    const base = dot > slash ? p.slice(0, dot) : p;
    return base + "-chu-thich.png";
}

const SAVE_SH = 'p="$1"; if [ -n "$2" ]; then case $p in "$2"/*) d=$(xdg-user-dir PICTURES 2>/dev/null); '
    + '{ [ -n "$d" ] && [ "$d" != "$HOME" ]; } || d=$HOME/Pictures; d=$d/Screenshots; mkdir -p -- "$d" || exit 1; p=$d/${p##*/};; esac; fi; '
    + 'b="${p%.png}"; i=1; while [ -e "$p" ]; do p="$b ($i).png"; i=$((i+1)); done; printf "%s" "$p"';

const LATEST_SH = 'rt="$1"; shift; f=""; for d in "$@"; do for x in "$d"/*.png; do [ -f "$x" ] || continue; if [ -z "$f" ] || [ "$x" -nt "$f" ]; then f="$x"; fi; done; done; '
    + 'if [ -z "$f" ] && wl-paste -l 2>/dev/null | grep -qx image/png; then f="$rt/sell-edit-$$.png"; wl-paste -t image/png > "$f" || f=""; fi; '
    + '[ -n "$f" ] || exit 1; printf "%s" "$f"';

if (typeof module !== "undefined") module.exports = { KINDS, COLORS, WIDTHS, MIN_DRAG, begin, drag, finish, textShape, textSize, styleFor, history, add, canUndo, canRedo, undo, redo, arrowHead, fit, toImage, outName, SAVE_SH, rectOf, cropOf, isCropped, pixelGrid, LATEST_SH };
