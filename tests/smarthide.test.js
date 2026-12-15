// 6.47: smart auto-hide — the bar stays shown while nothing covers it, and slides away once a
// window of this screen's active workspace reaches into its strip (bar.autoHide "smart").
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/smarthide.js");

const ws = [{ id: 1, output: "DP-1", is_active: true }, { id: 2, output: "DP-1", is_active: false }, { id: 3, output: "HDMI-A-1", is_active: true }];
const tiled = (id, wsId) => ({ id, workspace_id: wsId, is_floating: false, layout: { pos_in_scrolling_layout: [1, 1], tile_size: [1200, 1000], tile_pos_in_workspace_view: null } });
const floating = (id, wsId, x, y, w, h) => ({ id, workspace_id: wsId, is_floating: true, layout: { pos_in_scrolling_layout: null, tile_size: [w, h], tile_pos_in_workspace_view: [x, y] } });
const view = { width: 1920, height: 1080 };

test("covered: an empty active workspace → no; a tiled column (niri sends it no view position) → yes", () => {
    const s = { workspaces: ws, windows: [tiled(10, 2), tiled(11, 3)] };
    assert.equal(H.covered(s, "DP-1", "top", 40, view), false, "windows on another workspace / output");
    s.windows.push(tiled(12, 1));
    assert.equal(H.covered(s, "DP-1", "top", 40, view), true);
});

test("covered: a floating window counts only where it reaches into the bar's strip, on that edge", () => {
    const s = { workspaces: ws, windows: [floating(20, 1, 300, 200, 600, 400)] };
    assert.equal(H.covered(s, "DP-1", "top", 40, view), false);
    assert.equal(H.covered(s, "DP-1", "left", 40, view), false);
    s.windows = [floating(21, 1, 300, 20, 600, 400)];
    assert.equal(H.covered(s, "DP-1", "top", 40, view), true);
    assert.equal(H.covered(s, "DP-1", "bottom", 40, view), false);
    s.windows = [floating(22, 1, 1500, 700, 400, 370)];
    assert.equal(H.covered(s, "DP-1", "bottom", 40, view), true);
    assert.equal(H.covered(s, "DP-1", "right", 40, view), true);
    assert.equal(H.covered(s, "DP-1", "left", 40, view), false);
    s.windows = [Object.assign(floating(23, 1, 0, 0, 10, 10), { layout: { tile_size: [10, 10], tile_pos_in_workspace_view: null } })];
    assert.equal(H.covered(s, "DP-1", "top", 40, view), false, "a floating window with no position: unknown, not covering");
});

test("covered: no niri state / output unknown → not covered", () => {
    assert.equal(H.covered(null, "DP-1", "top", 40, view), false);
    assert.equal(H.covered({ workspaces: ws, windows: [tiled(1, 1)] }, "eDP-1", "top", 40, view), false);
});
