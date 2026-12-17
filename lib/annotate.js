// 6.134: screenshot annotation (docs/6.134-annotate.md). Shapes live in the image's own pixels (the
// saved file is full size whatever the screen shows): { kind: arrow | box | pen | text | blur, color,
// width, x1, y1, x2, y2 } (pen: points [x, y, …]; text: text, size).

const KINDS = ["arrow", "box", "pen", "text", "blur"];
const COLORS = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#ffffff", "#000000"];
const WIDTHS = [3, 6, 12];
const MIN_DRAG = 4;          // shorter than this (image px): a click, not a shape

function _num(v) { return Math.round(Number(v) * 10) / 10; }

// A shape being drawn: begin at a point, drag to the next, finish → the shape or null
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
    return { kind: d.kind, color: d.color, width: d.width, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 };
}
function textShape(p, text, style) {
    const t = String(text || "").trim();
    if (!t) return null;
    const s = style || {};
    return { kind: "text", color: s.color || COLORS[0], width: s.width || WIDTHS[0], x1: _num(p.x), y1: _num(p.y), text: t, size: s.size || textSize(s.width || WIDTHS[0]) };
}
// the text size for a line width (the three widths: 28 / 40 / 64 px of image)
function textSize(width) { return width >= 12 ? 64 : width >= 6 ? 40 : 28; }

// The pen picked in the toolbar, in the picture's own pixels: a picture shown at `scale` gets strokes
// and text as thick as they look on screen
function styleFor(color, widthIdx, scale) {
    const i = Math.max(0, Math.min(WIDTHS.length - 1, Math.round(_num(widthIdx))));
    const k = scale > 0 ? 1 / scale : 1;
    return { color: color || COLORS[0], width: WIDTHS[i] * k, size: textSize(WIDTHS[i]) * k };
}

// Undo / redo: shapes drawn, shapes undone (newest last)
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

// The two back corners of an arrow's head at (x2, y2), from (x1, y1); bigger with the line
function arrowHead(x1, y1, x2, y2, width) {
    const len = Math.max(14, width * 4.5), a = Math.atan2(y2 - y1, x2 - x1), spread = Math.PI / 7;
    return [{ x: x2 - len * Math.cos(a - spread), y: y2 - len * Math.sin(a - spread) },
            { x: x2 - len * Math.cos(a + spread), y: y2 - len * Math.sin(a + spread) }];
}

// The image inside an area (never enlarged), centred: { scale, x, y, w, h } in area pixels
function fit(imgW, imgH, areaW, areaH) {
    const scale = Math.min(1, areaW / Math.max(1, imgW), areaH / Math.max(1, imgH));
    const w = Math.round(imgW * scale), h = Math.round(imgH * scale);
    return { scale, x: Math.round((areaW - w) / 2), y: Math.round((areaH - h) / 2), w, h };
}
function toImage(f, p) { return { x: _num((p.x - f.x) / f.scale), y: _num((p.y - f.y) / f.scale) }; }

// Where the result is saved: next to the original, "-chu-thich.png" (a free name is picked when saving)
function outName(path) {
    const p = String(path);
    const slash = p.lastIndexOf("/"), dot = p.lastIndexOf(".");
    const base = dot > slash ? p.slice(0, dot) : p;
    return base + "-chu-thich.png";
}
// A free name: "x-chu-thich.png", else "x-chu-thich (1).png"… — sh: prints it
const FREE_SH = 'p="$1"; b="${p%.png}"; i=1; while [ -e "$p" ]; do p="$b ($i).png"; i=$((i+1)); done; printf "%s" "$p"';

if (typeof module !== "undefined") module.exports = { KINDS, COLORS, WIDTHS, MIN_DRAG, begin, drag, finish, textShape, textSize, styleFor, history, add, canUndo, canRedo, undo, redo, arrowHead, fit, toImage, outName, FREE_SH };
