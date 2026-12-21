const SIDES = ["left", "center", "right"];

function _arr(x) { return Array.isArray(x) ? x.slice() : (x && typeof x.length === "number" ? Array.prototype.slice.call(x) : []); }

function moveModule(groups, id, side, index) {
    const g = {};
    for (const s of SIDES) g[s] = _arr(groups && groups[s]);
    if (SIDES.indexOf(side) < 0) return g;
    let at = Math.max(0, Math.min(g[side].length, index));
    const from = g[side].indexOf(id);
    if (from >= 0 && from < at) at--;
    for (const s of SIDES) g[s] = g[s].filter(m => m !== id);
    g[side].splice(at, 0, id);
    return g;
}

function insertIndex(rects, px, py) {
    const r = rects || [];
    for (let i = 0; i < r.length; i++) {
        const c = r[i];
        if (py < c.y - 4) return i;
        if (py <= c.y + c.h + 4 && px < c.x + c.w / 2) return i;
    }
    return r.length;
}

function dropMarker(rects, idx, spacing) {
    const r = rects || [];
    if (!r.length) return { x: 0, y: 0, h: 34 };
    if (idx < r.length) return { x: r[idx].x - spacing / 2, y: r[idx].y, h: r[idx].h };
    const l = r[r.length - 1];
    return { x: l.x + l.w + spacing / 2, y: l.y, h: l.h };
}

if (typeof module !== "undefined") module.exports = { SIDES, moveModule, insertIndex, dropMarker };
