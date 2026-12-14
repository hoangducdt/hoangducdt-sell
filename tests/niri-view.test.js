"use strict";
// Viewport (5.90): which columns of a workspace the screen shows, and how many hide past each edge,
// from each tile's tile_pos_in_workspace_view (niri resends it whenever the view scrolls).
const test = require("node:test");
const assert = require("node:assert");
const N = require("../lib/niri.js");

// one tile: column, row, view x, width
const tile = (id, col, row, x, w, ws) => ({ id, workspace_id: ws || 1,
    layout: { pos_in_scrolling_layout: [col, row], tile_size: [w, 500], tile_pos_in_workspace_view: [x, 40 + row * 500] } });

test("columns past both edges are counted; the nearest hidden one is the target", () => {
    const s = { workspaces: [{ id: 1 }], windows: [
        tile(1, 1, 1, -2000, 900), tile(2, 2, 1, -1000, 900), tile(3, 3, 1, 20, 900), tile(4, 3, 2, 20, 900),
        tile(5, 4, 1, 940, 900), tile(6, 5, 1, 1860, 900), tile(7, 6, 1, 2780, 900),
        { id: 8, workspace_id: 1, layout: { pos_in_scrolling_layout: null, tile_size: [300, 300], tile_pos_in_workspace_view: [5000, 0] } },
        tile(9, 1, 1, 9000, 900, 2) ] };
    assert.deepEqual(N.viewOf(s, 1, 1920), {
        first: 2, last: 4,
        left: { count: 2, windowId: 2 },
        right: { count: 1, windowId: 7 } });
});

test("a partly shown column counts as shown; a column touching the edge from outside does not", () => {
    const s = { workspaces: [{ id: 1 }], windows: [tile(1, 1, 1, -900, 900), tile(2, 2, 1, -300, 900), tile(3, 3, 1, 1919.5, 900)] };
    assert.deepEqual(N.viewOf(s, 1, 1920), { first: 1, last: 1, left: { count: 1, windowId: 1 }, right: { count: 1, windowId: 3 } });
});

test("all shown, nothing hidden", () => {
    const s = { workspaces: [{ id: 1 }], windows: [tile(1, 1, 1, 20, 900), tile(2, 2, 1, 940, 900)] };
    assert.deepEqual(N.viewOf(s, 1, 1920), { first: 0, last: 1, left: { count: 0, windowId: -1 }, right: { count: 0, windowId: -1 } });
});

test("no view position from niri, no width or no columns: unknown (null)", () => {
    const old = { workspaces: [{ id: 1 }], windows: [{ id: 1, workspace_id: 1, layout: { pos_in_scrolling_layout: [1, 1], tile_size: [900, 500] } }] };
    assert.equal(N.viewOf(old, 1, 1920), null);
    assert.equal(N.viewOf({ workspaces: [], windows: [tile(1, 1, 1, 0, 900)] }, 1, 0), null);
    assert.equal(N.viewOf({ workspaces: [], windows: [] }, 1, 1920), null);
});

// audit 7 R5#F1: niri does not send a view position for every tile. 26.04 sends none for tiled windows
// (tile.rs ipc_layout_template: None; only floating ones get one); later niri clears it for every tile
// outside the view, "to avoid IPC spam" (scrolling.rs tiles_with_ipc_layouts). A tile without one is
// off screen, on the side its column index says.
const hidden = (id, col, row, ws) => ({ id, workspace_id: ws || 1, layout: { pos_in_scrolling_layout: [col, row], tile_size: [900, 500], tile_pos_in_workspace_view: null } });
test("tiles niri sends without a view position are off screen, on the side of their column (audit 7 R5#F1)", () => {
    const s = { workspaces: [{ id: 1 }], windows: [hidden(1, 1, 1), hidden(2, 2, 1), tile(3, 3, 1, 20, 900), tile(4, 4, 1, 940, 900), hidden(5, 5, 1), hidden(6, 6, 1), hidden(7, 6, 2)] };
    assert.deepEqual(N.viewOf(s, 1, 1920), { first: 2, last: 3, left: { count: 2, windowId: 2 }, right: { count: 2, windowId: 5 } });
});
test("no tiled window with a view position (niri 26.04): unknown, and the view is reported unsupported (audit 7 R5#F1)", () => {
    const s = { workspaces: [{ id: 1 }], windows: [hidden(1, 1, 1), hidden(2, 2, 1)] };
    assert.equal(N.viewOf(s, 1, 1920), null);
    assert.equal(N.viewSupported(s), false);
    assert.equal(N.viewSupported({ windows: [tile(1, 1, 1, 0, 900)] }), true);
    assert.equal(N.viewSupported({ windows: [] }), null, "no tiled window: nothing to tell");
});
