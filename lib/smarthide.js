function covered(s, output, edge, thick, view) {
    if (!s) return false;
    const ws = (s.workspaces || []).find(w => w.output === output && w.is_active);
    if (!ws) return false;
    const W = view && view.width || 0, Hh = view && view.height || 0;
    for (const w of s.windows || []) {
        if (w.workspace_id !== ws.id) continue;
        const l = w.layout || {};
        if (!w.is_floating) return true;
        const p = l.tile_pos_in_workspace_view, sz = l.tile_size;
        if (!Array.isArray(p) || !Array.isArray(sz)) continue;
        const x = p[0], y = p[1], r = x + sz[0], b = y + sz[1];
        if (r <= 0 || b <= 0 || (W && x >= W) || (Hh && y >= Hh)) continue;
        if (edge === "top" && y < thick) return true;
        if (edge === "bottom" && Hh && b > Hh - thick) return true;
        if (edge === "left" && x < thick) return true;
        if (edge === "right" && W && r > W - thick) return true;
    }
    return false;
}

function share(s, output, view) {
    const ws = s && (s.workspaces || []).find(w => w.output === output && w.is_active);
    if (!ws) return 0;
    const here = (s.windows || []).filter(w => w.workspace_id === ws.id);
    const placed = w => w.layout && Array.isArray(w.layout.tile_pos_in_workspace_view) && Array.isArray(w.layout.tile_size);
    const tiled = here.filter(w => !w.is_floating);
    if (tiled.length && !tiled.some(placed)) return 1;
    const W = view && view.width || 0, Hh = view && view.height || 0;
    if (!here.length) return 0;
    if (!(W > 0 && Hh > 0)) return 1;
    const clamp = (v, top) => Math.max(0, Math.min(top, v));
    const boxes = here.filter(placed).map(w => {
        const p = w.layout.tile_pos_in_workspace_view, z = w.layout.tile_size;
        return { l: clamp(p[0], W), t: clamp(p[1], Hh), r: clamp(p[0] + z[0], W), b: clamp(p[1] + z[1], Hh) };
    }).filter(b => b.r > b.l && b.b > b.t);
    const xs = [...new Set(boxes.map(b => b.l).concat(boxes.map(b => b.r)))].sort((a, b) => a - b);
    let area = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
        let end = 0, high = 0;
        for (const b of boxes.filter(k => k.l <= xs[i] && k.r >= xs[i + 1]).sort((m, n) => m.t - n.t)) {
            high += Math.max(0, b.b - Math.max(end, b.t));
            end = Math.max(end, b.b);
        }
        area += high * (xs[i + 1] - xs[i]);
    }
    return area / (W * Hh);
}

const MOSTLY = 0.8;
function mostlyCovered(s, output, view) { return share(s, output, view) >= MOSTLY; }

if (typeof module !== "undefined") module.exports = { covered, share, mostlyCovered, MOSTLY };
