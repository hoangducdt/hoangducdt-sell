// Widget editor geometry, shared by the desktop editor (px rects, lib/widgets.js) and the lock /
// login editor (fractions of the screen, sddm/hoangducdt/layout.js). A rect is { x, y, w, h } in
// px, top-left origin. The editor drafts with move / resize while dragging (no snap, no clamp, so
// the proxy follows the pointer) and keeps finish() of the draft on release.
// Plain functions (no .pragma): also loaded by node for the tests.

function _n(v, d) { return typeof v === "number" && isFinite(v) ? v : d; }
// min: a number (both sides) or { w, h }
function _min(min) {
    if (min && typeof min === "object") return { w: _n(min.w, 0), h: _n(min.h, 0) };
    return { w: _n(min, 0), h: _n(min, 0) };
}
function _rect(r) { r = r || {}; return { x: _n(r.x, 0), y: _n(r.y, 0), w: _n(r.w, 0), h: _n(r.h, 0) }; }
function _snap(v, g) { return Math.max(0, Math.round(v / g) * g); }

function move(r0, dx, dy) {
    var r = _rect(r0);
    return { x: r.x + _n(dx, 0), y: r.y + _n(dy, 0), w: r.w, h: r.h };
}

// From the bottom-right corner: the top-left stays. aspect: both sides by one factor (a widget
// drawn scaled, e.g. the login card), led by the horizontal drag.
function resize(r0, dx, dy, min, aspect) {
    var r = _rect(r0), m = _min(min);
    if (aspect && r.w > 0 && r.h > 0) {
        var k = Math.max(m.w / r.w, m.h / r.h, (r.w + _n(dx, 0)) / r.w);
        return { x: r.x, y: r.y, w: r.w * k, h: r.h * k };
    }
    return { x: r.x, y: r.y, w: Math.max(m.w, r.w + _n(dx, 0)), h: Math.max(m.h, r.h + _n(dy, 0)) };
}

// every edge on the grid (not left of / above the screen), at least one cell wide and high
function snapRect(r0, grid) {
    var r = _rect(r0), g = _n(grid, 8) > 0 ? grid : 8;
    return { x: _snap(r.x, g), y: _snap(r.y, g), w: Math.max(g, _snap(r.w, g)), h: Math.max(g, _snap(r.h, g)) };
}

// whole px, size between the minimum and the screen, wholly on screen
function clamp(r0, W, H, min) {
    var r = _rect(r0), m = _min(min);
    var w = Math.max(m.w, Math.min(W, Math.round(r.w)));
    var h = Math.max(m.h, Math.min(H, Math.round(r.h)));
    return { x: Math.max(0, Math.min(W - w, Math.round(r.x))), y: Math.max(0, Math.min(H - h, Math.round(r.y))), w: w, h: h };
}

// The rect kept on release. o: { grid (8), min (48), snap (true), aspect (false) }.
// aspect: only the position snaps; the size scales (ratio kept) to fit the screen.
function finish(r0, W, H, o) {
    o = o || {};
    var g = _n(o.grid, 8), m = _min(o.min === undefined ? 48 : o.min), r = _rect(r0);
    if (o.aspect && r.w > 0 && r.h > 0) {
        var k = Math.min(W / r.w, H / r.h, Math.max(1, m.w / r.w, m.h / r.h));
        var w = Math.round(r.w * k), h = Math.round(r.h * k);
        var x = o.snap === false ? r.x : _snap(r.x, g), y = o.snap === false ? r.y : _snap(r.y, g);
        return { x: Math.max(0, Math.min(W - w, Math.round(x))), y: Math.max(0, Math.min(H - h, Math.round(y))), w: w, h: h };
    }
    return clamp(o.snap === false ? r : snapRect(r, g), W, H, m);
}

// px rect ↔ fractions of a W×H screen as layout.js keeps them: (x, y) the centre, or with
// align "left" / "right" the left / right edge at x (y always the centre); w, h the box.
// toPx rounds to whole px, so px → fraction → px gives the same rect back.
function toFrac(r0, W, H, align) {
    var r = _rect(r0), SW = Math.max(1, _n(W, 1)), SH = Math.max(1, _n(H, 1));
    var ax = align === "left" ? r.x : align === "right" ? r.x + r.w : r.x + r.w / 2;
    return { x: ax / SW, y: (r.y + r.h / 2) / SH, w: r.w / SW, h: r.h / SH };
}
function toPx(f0, W, H, align) {
    var f = _rect(f0), SW = Math.max(1, _n(W, 1)), SH = Math.max(1, _n(H, 1));
    var w = Math.round(f.w * SW), h = Math.round(f.h * SH), ax = f.x * SW;
    var left = align === "left" ? ax : align === "right" ? ax - w : ax - w / 2;
    return { x: Math.round(left) || 0, y: Math.round(f.y * SH - h / 2) || 0, w: w, h: h };   // (no -0)
}

if (typeof module !== "undefined") module.exports = { move: move, resize: resize, snapRect: snapRect, clamp: clamp, finish: finish, toFrac: toFrac, toPx: toPx };
