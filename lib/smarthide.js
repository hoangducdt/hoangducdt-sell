// 6.47: smart auto-hide for the bar (bar.smartHide, with bar.autoHide on — like dock.smartHide):
// shown while nothing covers it, slides away once a window of this screen's active workspace
// reaches into its strip. Hidden or not, the bar reserves no space then, so windows use the
// whole screen and a tiled column always covers the strip — niri 26.04 sends no view position for
// tiled windows at all, so a tiled one on the active workspace counts as covering. A floating
// window counts where its tile reaches into the strip (`thick` px from that edge of the view).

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
        if (r <= 0 || b <= 0 || (W && x >= W) || (Hh && y >= Hh)) continue;   // off screen
        if (edge === "top" && y < thick) return true;
        if (edge === "bottom" && Hh && b > Hh - thick) return true;
        if (edge === "left" && x < thick) return true;
        if (edge === "right" && W && r > W - thick) return true;
    }
    return false;
}

if (typeof module !== "undefined") module.exports = { covered };
