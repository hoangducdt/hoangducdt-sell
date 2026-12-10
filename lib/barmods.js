// Bar module groups ({ left, center, right }) — drag & drop reordering.
const SIDES = ["left", "center", "right"];

function _arr(x) { return Array.isArray(x) ? x.slice() : (x && typeof x.length === "number" ? Array.prototype.slice.call(x) : []); }

// Moves (or adds) module `id` to `side` before position `index` (in that side's current list,
// counted before removing `id`, as the user sees it while dragging).
function moveModule(groups, id, side, index) {
    const g = {};
    for (const s of SIDES) g[s] = _arr(groups && groups[s]);
    if (SIDES.indexOf(side) < 0) return g;
    let at = Math.max(0, Math.min(g[side].length, index));
    const from = g[side].indexOf(id);
    if (from >= 0 && from < at) at--;          // same list: its own slot disappears
    for (const s of SIDES) g[s] = g[s].filter(m => m !== id);
    g[side].splice(at, 0, id);
    return g;
}

// Insertion slot for a pointer at (px, py) among chips laid out in a wrapping flow (rects in
// order, { x, y, w, h }): the first chip on a later row, or on the pointer's row whose centre is
// right of the pointer.
function insertIndex(rects, px, py) {
    const r = rects || [];
    for (let i = 0; i < r.length; i++) {
        const c = r[i];
        if (py < c.y - 4) return i;                                     // a row below the pointer
        if (py <= c.y + c.h + 4 && px < c.x + c.w / 2) return i;        // on its row, left of centre
    }
    return r.length;
}

// Where to draw the insertion line for slot `idx` (spacing = the flow's gap): { x, y, h }.
function dropMarker(rects, idx, spacing) {
    const r = rects || [];
    if (!r.length) return { x: 0, y: 0, h: 34 };
    if (idx < r.length) return { x: r[idx].x - spacing / 2, y: r[idx].y, h: r[idx].h };
    const l = r[r.length - 1];
    return { x: l.x + l.w + spacing / 2, y: l.y, h: l.h };
}

if (typeof module !== "undefined") module.exports = { SIDES, moveModule, insertIndex, dropMarker };
