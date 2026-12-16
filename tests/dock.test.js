const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/dock.js");

const w = (id, app, ts, focused) => ({ id, app_id: app, is_focused: !!focused, focus_timestamp: { secs: ts, nanos: 0 } });

test("pinned first (in order), then running apps by first appearance", () => {
  const items = D.buildItems(["kitty", "firefox"], [w(1, "code", 5), w(2, "kitty", 3), w(3, "code", 9)]);
  assert.deepEqual(items.map(i => i.appId), ["kitty", "firefox", "code"]);
  assert.equal(items[0].pinned, true);
  assert.equal(items[1].windows.length, 0);
  assert.deepEqual(items[2].windows.map(x => x.id), [3, 1]); // most recent first
});

test("app id matching is case-insensitive and keeps pinned spelling", () => {
  const items = D.buildItems(["org.gnome.Nautilus"], [w(1, "org.gnome.nautilus", 1)]);
  assert.equal(items.length, 1);
  assert.equal(items[0].appId, "org.gnome.Nautilus");
  assert.equal(items[0].windows.length, 1);
});

test("focused flag and windows without app_id", () => {
  const items = D.buildItems([], [w(1, "a", 1, true), w(2, null, 2)]);
  assert.equal(items.length, 1);
  assert.equal(items[0].focused, true);
});

test("pickWindow: most recent, or cycle when app already focused", () => {
  const item = { windows: [w(3, "a", 9), w(1, "a", 5), w(2, "a", 1)] };
  assert.equal(D.pickWindow(item, 99), 3);
  assert.equal(D.pickWindow(item, 3), 1);
  assert.equal(D.pickWindow(item, 2), 3);
  assert.equal(D.pickWindow({ windows: [] }, 1), null);
});

test("togglePin adds or removes (case-insensitive)", () => {
  assert.deepEqual(D.togglePin(["a"], "b"), ["a", "b"]);
  assert.deepEqual(D.togglePin(["Org.X", "b"], "org.x"), ["b"]);
});

test("scopeWindows: all / output / workspace", () => {
  const ws = [{ id: 1, output: "DP-1", is_active: true }, { id: 2, output: "DP-1", is_active: false }, { id: 3, output: "DP-3", is_active: true }];
  const wins = [{ id: 10, app_id: "a", workspace_id: 1 }, { id: 11, app_id: "b", workspace_id: 2 }, { id: 12, app_id: "c", workspace_id: 3 }];
  assert.deepEqual(D.scopeWindows(wins, ws, "all", "DP-1").map(w => w.id), [10, 11, 12]);
  assert.deepEqual(D.scopeWindows(wins, ws, "output", "DP-1").map(w => w.id), [10, 11]);
  assert.deepEqual(D.scopeWindows(wins, ws, "workspace", "DP-1").map(w => w.id), [10]);
});

test("buildItems with showRunning=false keeps only pinned apps", () => {
  const items = D.buildItems(["kitty"], [{ id: 1, app_id: "kitty" }, { id: 2, app_id: "firefox" }], { showRunning: false });
  assert.deepEqual(items.map(i => i.appId), ["kitty"]);
  assert.equal(items[0].windows.length, 1);
});

test("dockEdge: the configured edge, moved to the opposite one when the bar is there", () => {
  assert.equal(D.dockEdge("bottom", "top", true), "bottom");
  assert.equal(D.dockEdge("left", "top", true), "left");
  assert.equal(D.dockEdge("top", "top", true), "bottom");
  assert.equal(D.dockEdge("right", "right", true), "left");
  assert.equal(D.dockEdge("top", "top", false), "top");       // no bar: anywhere
  assert.equal(D.dockEdge("nonsense", "top", true), "bottom");
});

test("dockLook: every bar-like style resolves to a shape", () => {
  assert.deepEqual(D.STYLES, ["auto", "floating", "attached", "flat", "glass", "compact"]);
  assert.equal(D.dockLook("auto", false).floating, true);
  assert.equal(D.dockLook("auto", true).floating, false);
  const f = D.dockLook("flat", false);
  assert.equal(f.floating, false); assert.equal(f.square, true);
  const g = D.dockLook("glass", false);
  assert.equal(g.floating, true); assert.ok(g.border > 0.12);   // (its see-through is the shared transparency)
  assert.ok(D.dockLook("compact", false).scale < 1);
  assert.equal(D.dockLook("attached", false).floating, false);
  assert.equal(D.dockLook("attached", false).square, false);
  assert.equal(D.dockLook("weird", true).floating, false);   // unknown = auto
});

test("placeEdges: moving the bar or the dock onto the other's edge swaps them", () => {
  assert.deepEqual(D.placeEdges("bar", "bottom", "top", "bottom"), { bar: "bottom", dock: "top" });
  assert.deepEqual(D.placeEdges("dock", "top", "top", "bottom"), { bar: "bottom", dock: "top" });
  assert.deepEqual(D.placeEdges("dock", "left", "top", "bottom"), { bar: "top", dock: "left" });
  assert.deepEqual(D.placeEdges("bar", "right", "top", "left"), { bar: "right", dock: "left" });
  assert.deepEqual(D.placeEdges("bar", "left", "top", "left"), { bar: "left", dock: "top" });
});

test("movePinned: drops a pinned app at a new index (clamped); unpinned apps are not moved", () => {
  const p = ["a", "b", "c", "d"];
  assert.deepEqual(D.movePinned(p, "a", 2), ["b", "c", "a", "d"]);
  assert.deepEqual(D.movePinned(p, "d", 0), ["d", "a", "b", "c"]);
  assert.deepEqual(D.movePinned(p, "b", 99), ["a", "c", "d", "b"]);
  assert.deepEqual(D.movePinned(p, "c", -3), ["c", "a", "b", "d"]);
  assert.deepEqual(D.movePinned(p, "x", 1), p);
  assert.deepEqual(p, ["a", "b", "c", "d"]);   // not mutated
});

test("dropPinned: the dragged app lands in the slot under the pointer (slot = index before the move)", () => {
  const p = ["a", "b", "c", "d"];
  assert.deepEqual(D.dropPinned(p, "a", 3), ["b", "c", "a", "d"]);   // between c and d
  assert.deepEqual(D.dropPinned(p, "a", 4), ["b", "c", "d", "a"]);   // the end
  assert.deepEqual(D.dropPinned(p, "d", 0), ["d", "a", "b", "c"]);
  assert.deepEqual(D.dropPinned(p, "b", 1), p);                       // its own slot
  assert.deepEqual(D.dropPinned(p, "x", 1), p);
});

test("addPinned: appends a new app once; empty ids ignored", () => {
  assert.deepEqual(D.addPinned(["a"], "b"), ["a", "b"]);
  assert.deepEqual(D.addPinned(["a", "b"], "a"), ["a", "b"]);
  assert.deepEqual(D.addPinned(null, "a"), ["a"]);
  assert.deepEqual(D.addPinned(["a"], ""), ["a"]);
});

// 4.7 LOW (giám sát C): the space kept for a dock that doesn't hide = the dock as drawn
// (icon × style scale + item padding 16 + 4) + the floating gap
test("dockReserve follows the style scale and the floating gap", () => {
  assert.equal(D.dockReserve(30, D.dockLook("attached", false), 8), 50);
  assert.equal(D.dockReserve(30, D.dockLook("floating", false), 8), 58);
  assert.equal(D.dockReserve(30, D.dockLook("compact", false), 8), 24 + 20 + 8);
});
test("dock look: no opacity of its own — one transparency for bar, dock and panels (user 2026-12-06)", () => {
  for (const st of D.STYLES) assert.equal("opacity" in D.dockLook(st, false), false, st);
  assert.equal(D.dockOpacity, undefined);
  const dock = require("fs").readFileSync(require("path").join(__dirname, "../modules/dock/Dock.qml"), "utf8");
  assert.match(dock, /fillColor: !win\.showBackground \? "transparent" : Theme\.frameColor/);
});

test("buildItems: a pinned app that isn't installed (no desktop entry) and has no window is left out — never a dead icon (audit 3 R4#11)", () => {
    const D = require("../lib/dock.js");
    const it = D.buildItems(["kitty", "firefox"], [], { installed: id => id === "kitty" });
    assert.deepEqual(it.map(x => x.appId), ["kitty"]);
    const run = D.buildItems(["firefox"], [{ id: 1, app_id: "firefox" }], { installed: () => false });
    assert.deepEqual(run.map(x => x.appId), ["firefox"], "running: shown even without an entry");
    assert.equal(D.buildItems(["x"], []).length, 1, "no check given: as before");
});

// audit 8 R2#M4 / audit 9 R1-L9, R2-M2: with no desktop entry, "open" / "new window" ran the app_id as a
// program — a client names its own app_id, and a pin (a preset's too) named "poweroff" ran poweroff. A
// dock item starts only through its desktop entry; with none there is nothing to start.
test("the dock never runs an app_id that has no desktop entry (audit 9)", () => {
    assert.equal(D.launchArgv, undefined, "no app_id → argv path left");
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["DockItem.qml", "DockMenu.qml"]) {
        const s = fs.readFileSync(path.join(__dirname, "../modules/dock", f), "utf8");
        assert.doesNotMatch(s, /LoginEnv\.launch|launchArgv|Process|execDetached/, f);
        assert.match(s, /Apps\.exec\((win\.)?entry/, f);
    }
    const menu = fs.readFileSync(path.join(__dirname, "../modules/dock/DockMenu.qml"), "utf8");
    assert.match(menu, /label: I18n\.tr\("Cửa sổ mới"\)[\s\S]{0,80}visible: !!win\.entry|visible: !!win\.entry[\s\S]{0,120}"Cửa sổ mới"/, "the row shows only with an entry");
});

// 6.3: a window asking for attention (niri is_urgent) lights its dock icon; a click goes to it first
test("buildItems: urgent when one of the app's windows is urgent", () => {
  const items = D.buildItems(["kitty"], [{ id: 1, app_id: "kitty" }, { id: 2, app_id: "kitty", is_urgent: true }, { id: 3, app_id: "code" }]);
  assert.equal(items.find(i => i.appId === "kitty").urgent, true);
  assert.equal(items.find(i => i.appId === "code").urgent, false);
});
test("pickWindow: an urgent window first, before the most recent / the cycle", () => {
  const item = { windows: [{ id: 3 }, { id: 1, is_urgent: true }, { id: 2 }] };
  assert.equal(D.pickWindow(item, 99), 1);
  assert.equal(D.pickWindow(item, 3), 1);
  assert.equal(D.pickWindow(item, 1), 2);   // the urgent one focused (niri clears is_urgent soon after): cycle on
});

test("6.86.1 withButtons: launcher first, trash last (with its count), off = the items as they are", () => {
  const items = D.buildItems(["kitty"], []);
  assert.deepEqual(D.withButtons(items, {}).map(i => i.appId), ["kitty"]);
  const all = D.withButtons(items, { launcher: true, trash: true, trashCount: 3 });
  assert.deepEqual(all.map(i => i.appId), ["sell:launcher", "kitty", "sell:trash"]);
  assert.deepEqual(all.map(i => i.kind), ["launcher", "app", "trash"]);
  assert.equal(all[2].count, 3);
  // a button is never pinned, has no window, never dragged or counted as running
  for (const b of [all[0], all[2]]) { assert.equal(b.pinned, false); assert.deepEqual(b.windows, []); }
  assert.equal(D.withButtons(items, { trash: true, trashCount: -2 })[1].count, 0);
});

test("6.86.2 withOverflow: apps past the limit go into one '…' button; the dock's buttons stay", () => {
  const apps = D.buildItems(["a", "b", "c", "d", "e"], [{ id: 1, app_id: "e", is_focused: true, is_urgent: true, focus_timestamp: { secs: 1 } }]);
  const all = D.withButtons(apps, { launcher: true, trash: true });
  // 7 slots, room for 5: launcher, a, b, …, trash — the button takes the last app slot
  const out = D.withOverflow(all, 5);
  assert.deepEqual(out.map(i => i.appId), ["sell:launcher", "a", "b", "sell:overflow", "sell:trash"]);
  const more = out[3];
  assert.equal(more.kind, "overflow");
  assert.deepEqual(more.items.map(i => i.appId), ["c", "d", "e"]);
  assert.equal(more.focused, true);   // a hidden app is focused / urgent: the button says so
  assert.equal(more.urgent, true);
  assert.equal(more.pinned, false);
  // it all fits, or no limit: as it is
  assert.deepEqual(D.withOverflow(all, 7).map(i => i.appId), all.map(i => i.appId));
  assert.deepEqual(D.withOverflow(all, 0).map(i => i.appId), all.map(i => i.appId));
  // never fewer than one app beside the button
  assert.deepEqual(D.withOverflow(D.buildItems(["a", "b", "c"], []), 1).map(i => i.appId), ["a", "sell:overflow"]);
});

test("6.86.2 fitCount: how many cells fit along the screen (90% of it)", () => {
  assert.equal(D.fitCount(1000, 42), Math.floor((900 - 12) / 44));
  assert.equal(D.fitCount(0, 42), 0);
});
