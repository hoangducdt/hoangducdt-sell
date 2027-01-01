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

test("share: how much of the screen the windows in view really cover", () => {
    const at = (id, x, y, w, h, wsId) => ({ id, workspace_id: wsId || 1, is_floating: false, layout: { tile_size: [w, h], tile_pos_in_workspace_view: [x, y] } });
    const share = (...windows) => H.share({ workspaces: ws, windows }, "DP-1", view);
    assert.equal(share(), 0);
    assert.equal(share(at(1, 0, 0, 960, 1080)), 0.5);
    assert.equal(share(at(1, 0, 0, 960, 1080), at(2, 960, 0, 960, 1080)), 1);
    assert.equal(share(at(1, 0, 0, 960, 1080), at(2, 0, 0, 960, 1080)), 0.5, "stacked windows count once");
    assert.equal(share(at(1, 480, 0, 960, 1080), at(2, 960, 0, 960, 540)), 0.625, "overlap counts once");
    assert.equal(share(at(1, -480, 0, 960, 1080)), 0.25, "the part outside the screen does not count");
    assert.equal(share(at(1, 0, 0, 1920, 1080, 2), at(2, 0, 0, 1920, 1080, 3)), 0, "another workspace or screen");
    assert.equal(share(floating(3, 1, 0, 0, 960, 540)), 0.25);
    assert.equal(share(at(1, 0, 0, 960, 1080), tiled(4, 1)), 0.5, "a column scrolled out of view has no position");
    assert.equal(share(tiled(4, 1)), 1, "a compositor that gives no position for any column: treated as covered");
    assert.equal(H.share({ workspaces: ws, windows: [tiled(4, 1)] }, "DP-9", view), 0);
    assert.equal(H.share(null, "DP-1", view), 0);
    assert.equal(H.share({ workspaces: ws, windows: [at(1, 0, 0, 10, 10)] }, "DP-1", { width: 0, height: 0 }), 1, "unknown screen size");
});

test("mostly covered: a third, half or two thirds of the screen leaves the desktop moving, a full width window or two halves stop it", () => {
    const at = (id, x, w) => ({ id, workspace_id: 1, is_floating: false, layout: { tile_size: [w, 1010], tile_pos_in_workspace_view: [x, 54] } });
    const hidden = (...windows) => H.mostlyCovered({ workspaces: ws, windows }, "DP-1", view);
    for (const w of [619, 936, 1253]) assert.equal(hidden(at(1, 16, w)), false, String(w));
    assert.equal(hidden(at(1, 16, 1888)), true);
    assert.equal(hidden(at(1, 16, 936), at(2, 968, 936)), true);
    assert.equal(hidden(), false);
});

test("the desktop effects and the video follow the covered share, not the number of windows", () => {
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    for (const f of ["modules/background/Background.qml", "modules/background/WallpaperLayer.qml", "modules/widgets/WidgetHost.qml"]) assert.match(read(f), /Niri\.mostlyCovered\(/, f);
});

test("lib/ keeps to what Qt's JavaScript engine has: it has no Array.flatMap", () => {
    const fs = require("node:fs"), dir = require("node:path").join(__dirname, "../lib");
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".js") && /\.flatMap\(/.test(fs.readFileSync(require("node:path").join(dir, f), "utf8"))), []);
});
