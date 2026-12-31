const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/winthumb.js");

const W = (id, o) => Object.assign({ id, title: "w" + id, app_id: "app", workspace_id: 1, is_floating: false, focus_timestamp: { secs: id, nanos: 0 },
    layout: { tile_size: [800, 600], window_size: [800, 600], tile_pos_in_workspace_view: null, window_offset_in_tile: [0, 0] } }, o || {});
const screens = [{ name: "DP-1", width: 1920, height: 1080 }];

test("windowsOf: the app's windows, newest use first, at most 4", () => {
    const all = [W(1), W(2, { focus_timestamp: { secs: 50, nanos: 0 } }), W(3), W(4), W(5), W(6)];
    assert.deepEqual(T.windowsOf([1, 2, 3], all).map(w => w.id), [2, 3, 1]);
    assert.equal(T.windowsOf([1, 2, 3, 4, 5, 6], all).length, 4);
    assert.deepEqual(T.windowsOf([9], all), []);
    assert.deepEqual(T.windowsOf(null, all), []);
});

test("pictureOf: a floating window on a shown workspace → its frame on that screen, clamped", () => {
    const wss = [{ id: 1, output: "DP-1", is_active: true, active_window_id: 7 }];
    const f = W(1, { is_floating: true, layout: { tile_size: [410, 310], window_size: [400, 300], tile_pos_in_workspace_view: [100.5, 50], window_offset_in_tile: [5, 5] } });
    assert.deepEqual(T.pictureOf(f, wss, screens), { output: "DP-1", x: 106, y: 55, w: 400, h: 300, whole: false });
    const edge = W(2, { is_floating: true, layout: { tile_size: [400, 300], window_size: [400, 300], tile_pos_in_workspace_view: [1700, 900], window_offset_in_tile: [0, 0] } });
    assert.deepEqual(T.pictureOf(edge, wss, screens), { output: "DP-1", x: 1700, y: 900, w: 220, h: 180, whole: false });
    const off = W(3, { is_floating: true, layout: { tile_size: [400, 300], window_size: [400, 300], tile_pos_in_workspace_view: [5000, 900], window_offset_in_tile: [0, 0] } });
    assert.equal(T.pictureOf(off, wss, screens), null);
});

test("pictureOf: the shown workspace's chosen window, nearly as big as the screen → the whole screen", () => {
    const wss = [{ id: 1, output: "DP-1", is_active: true, active_window_id: 4 }];
    const big = W(4, { layout: { tile_size: [1888, 1010], window_size: [1888, 1010], tile_pos_in_workspace_view: null, window_offset_in_tile: [0, 0] } });
    assert.deepEqual(T.pictureOf(big, wss, screens), { output: "DP-1", x: 0, y: 0, w: 1920, h: 1080, whole: true });
    assert.equal(T.pictureOf(W(5, { layout: big.layout }), wss, screens), null);
    assert.equal(T.pictureOf(W(4), wss, screens), null);
});

test("pictureOf: a hidden workspace, an unknown screen, bad data → null", () => {
    const f = W(1, { is_floating: true, layout: { tile_size: [400, 300], window_size: [400, 300], tile_pos_in_workspace_view: [10, 10], window_offset_in_tile: [0, 0] } });
    assert.equal(T.pictureOf(f, [{ id: 1, output: "DP-1", is_active: false }], screens), null);
    assert.equal(T.pictureOf(f, [{ id: 1, output: "HDMI-9", is_active: true }], screens), null);
    assert.equal(T.pictureOf(null, [], screens), null);
    assert.equal(T.pictureOf(W(1, { layout: null }), [{ id: 1, output: "DP-1", is_active: true, active_window_id: 1 }], screens), null);
});

test("fitRect: a w × h picture inside a box, kept in proportion, centred", () => {
    assert.deepEqual(T.fitRect(1920, 1080, 200, 150), { x: 0, y: 18.75, w: 200, h: 112.5, scale: 200 / 1920 });
    assert.deepEqual(T.fitRect(300, 600, 200, 150), { x: 62.5, y: 0, w: 75, h: 150, scale: 0.25 });
    assert.deepEqual(T.fitRect(0, 0, 200, 150), { x: 0, y: 0, w: 0, h: 0, scale: 0 });
});

test("wsLabel: the workspace's name or number, and the screen when there are several", () => {
    const wss = [{ id: 1, idx: 2, name: null, output: "DP-1" }, { id: 2, idx: 1, name: "web", output: "HDMI-1" }];
    assert.equal(T.wsLabel(W(1), wss, 1), "2");
    assert.equal(T.wsLabel(W(1), wss, 2), "2 · DP-1");
    assert.equal(T.wsLabel(W(1, { workspace_id: 2 }), wss, 1), "web");
    assert.equal(T.wsLabel(W(1, { workspace_id: 9 }), wss, 1), "");
});

test("pictureOf / windowsOf: array-like values (QML sequences are not Array.isArray) work too", () => {
    const like = a => { const o = { length: a.length }; a.forEach((v, i) => { o[i] = v; }); return o; };
    const wss = [{ id: 1, output: "DP-1", is_active: true, active_window_id: 7 }];
    const f = W(1, { is_floating: true, layout: { tile_size: like([400, 300]), window_size: like([400, 300]), tile_pos_in_workspace_view: like([10, 20]), window_offset_in_tile: like([0, 0]) } });
    assert.deepEqual(T.pictureOf(f, wss, screens), { output: "DP-1", x: 10, y: 20, w: 400, h: 300, whole: false });
    assert.deepEqual(T.windowsOf(like([1]), [W(1)]).map(w => w.id), [1]);
});

test("shotArgv: one window, shrunk to the box, sharp on dense screens, never enlarged; a bad id or size runs nothing", () => {
    const w = (id, size) => ({ id, layout: { window_size: size } });
    const cmd = T.shotArgv(w(45, [1000, 500]), 200, 200, 1);
    assert.deepEqual([cmd[0], cmd[1], cmd.slice(-2)], ["sh", "-c", ["45", "0.2"]]);
    assert.match(cmd[2], /grim -T "\$1" -s "\$2" -t jpeg/);
    assert.equal(T.shotArgv(w(45, [1000, 500]), 200, 200, 2).at(-1), "0.4");
    assert.equal(T.shotArgv(w(45, [100, 50]), 200, 200, 2).at(-1), "1");
    for (const bad of [null, w(45, null), w(45, [0, 5]), w("45; x", [10, 10]), w(-1, [10, 10]), { id: 4 }]) assert.deepEqual(T.shotArgv(bad, 200, 200, 1), []);
    assert.deepEqual(T.shotArgv(w(45, [1000, 500]), 0, 200, 1), []);
});

test("a window's own picture comes first; the screen copy is only for a niri or grim that cannot take it", () => {
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    assert.match(read("modules/dock/WinThumb.qml"), /pic: own\.failed \? T\.pictureOf/);
    for (const f of ["modules/dock/WinThumb.qml", "modules/switcher/SwitcherCard.qml"]) assert.match(read(f), /WindowShot \{/, f);
});
