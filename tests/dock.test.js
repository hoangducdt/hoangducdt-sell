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
  // (transparent also while a menu draws the dock's surface merged with its own — DockMerge)
  assert.match(dock, /fillColor: !win\.showBackground \|\| win\.merged \? "transparent" : Theme\.frameColor/);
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

test("6.86.3 expandPinned + foldFolders: a folder token becomes one item holding its apps, where it is pinned", () => {
  const pinned = ["kitty", "folder:Dev", "firefox"];
  const folders = { Dev: ["code", "rider"], Empty: [] };
  const exp = D.expandPinned(pinned, folders);
  assert.deepEqual(exp, ["kitty", "code", "rider", "firefox"]);
  const wins = [{ id: 1, app_id: "code", is_focused: true, focus_timestamp: { secs: 1 } }];
  const items = D.foldFolders(D.buildItems(exp, wins), pinned, folders);
  assert.deepEqual(items.map(i => i.appId), ["kitty", "folder:Dev", "firefox"]);
  const f = items[1];
  assert.equal(f.kind, "folder");
  assert.equal(f.name, "Dev");
  assert.equal(f.pinned, true);            // dragged along the dock like an app
  assert.deepEqual(f.items.map(i => i.appId), ["code", "rider"]);
  assert.equal(f.focused, true);
  // a folder whose apps are all gone (not installed) is not drawn; a token without a folder neither
  const none = D.foldFolders(D.buildItems(D.expandPinned(["folder:Empty", "folder:Gone", "a"], folders), []), ["folder:Empty", "folder:Gone", "a"], folders);
  assert.deepEqual(none.map(i => i.appId), ["a"]);
});

test("6.86.3 addToFolder / removeFromFolder / folderOf", () => {
  // a new folder takes the app's place in the pinned list
  let r = D.addToFolder(["kitty", "code", "firefox"], {}, "code", "Dev");
  assert.deepEqual(r.pinned, ["kitty", "folder:Dev", "firefox"]);
  assert.deepEqual(r.folders, { Dev: ["code"] });
  // into an existing folder: leaves the pinned list, no duplicate
  r = D.addToFolder(r.pinned, r.folders, "firefox", "Dev");
  assert.deepEqual(r.pinned, ["kitty", "folder:Dev"]);
  assert.deepEqual(r.folders.Dev, ["code", "firefox"]);
  assert.deepEqual(D.addToFolder(r.pinned, r.folders, "firefox", "Dev").folders.Dev, ["code", "firefox"]);
  // an app not pinned (only running) joins too; moving between folders leaves the old one
  r = D.addToFolder(r.pinned, r.folders, "gimp", "Art");
  assert.deepEqual(r.pinned, ["kitty", "folder:Dev", "folder:Art"]);
  r = D.addToFolder(r.pinned, r.folders, "code", "Art");
  assert.deepEqual(r.folders, { Dev: ["firefox"], Art: ["gimp", "code"] });
  assert.equal(D.folderOf(r.folders, "code"), "Art");
  assert.equal(D.folderOf(r.folders, "kitty"), "");
  // out of a folder: back to the pinned list right after the folder; the last one out removes it
  r = D.removeFromFolder(r.pinned, r.folders, "firefox");
  assert.deepEqual(r.pinned, ["kitty", "firefox", "folder:Art"]);
  assert.deepEqual(Object.keys(r.folders), ["Art"]);
  // a bad name changes nothing
  assert.deepEqual(D.addToFolder(["a"], {}, "a", "  ").pinned, ["a"]);
  assert.equal(D.folderName("  Dev  "), "Dev");
  assert.equal(D.folderName("x".repeat(40)).length, 32);
});

test("6.86.3 newFolderName: the first free 'base N'", () => {
  assert.equal(D.newFolderName({}, "Thư mục"), "Thư mục 1");
  assert.equal(D.newFolderName({ "Thư mục 1": ["a"] }, "Thư mục"), "Thư mục 2");
});

test("6.86.4 renameFolder: key and token renamed; a taken or empty name changes nothing", () => {
  const pinned = ["a", "folder:Dev", "b"], folders = { Dev: ["x"], Art: ["y"] };
  const r = D.renameFolder(pinned, folders, "Dev", "  Code ");
  assert.deepEqual(r.pinned, ["a", "folder:Code", "b"]);
  assert.deepEqual(r.folders, { Art: ["y"], Code: ["x"] });
  assert.equal(r.ok, true);
  assert.equal(D.renameFolder(pinned, folders, "Dev", "Art").ok, false);
  assert.deepEqual(D.renameFolder(pinned, folders, "Dev", " ").pinned, pinned);
  assert.equal(D.renameFolder(pinned, folders, "Nope", "Z").ok, false);
  assert.equal(D.renameFolder(pinned, folders, "Dev", "Dev").ok, true);   // same name: nothing to do
});

test("6.86.4 dissolveFolder: its apps back in the pinned list where the folder was", () => {
  const r = D.dissolveFolder(["a", "folder:Dev", "b"], { Dev: ["x", "a", "y"], Art: ["z"] }, "Dev");
  assert.deepEqual(r.pinned, ["a", "x", "y", "b"]);   // (an app already pinned isn't doubled)
  assert.deepEqual(r.folders, { Art: ["z"] });
});

test("dock menu merge: skyline space (along, depth from the attach line) → window, per edge", () => {
  const W = 1000, H = 800, E = 10;
  const pt = (m, a, d) => [m[0] * a + m[1] * d + m[3], m[4] * a + m[5] * d + m[7]];
  assert.deepEqual(pt(D.edgeMatrix("bottom", W, H, E), 100, 30), [100, 760]);
  assert.deepEqual(pt(D.edgeMatrix("top", W, H, E), 100, 30), [100, 40]);
  assert.deepEqual(pt(D.edgeMatrix("left", W, H, E), 100, 30), [40, 100]);
  assert.deepEqual(pt(D.edgeMatrix("right", W, H, E), 100, 30), [960, 100]);
  // rects map the same way (blur pieces); ops and shapes kept
  const p = [{ shape: "rect", op: "add", x: 100, y: 0, w: 50, h: 30 }];
  assert.deepEqual(D.edgePieces(p, "bottom", W, H, E), [{ shape: "rect", op: "add", x: 100, y: 760, w: 50, h: 30 }]);
  assert.deepEqual(D.edgePieces(p, "top", W, H, E)[0], { shape: "rect", op: "add", x: 100, y: 10, w: 50, h: 30 });
  assert.deepEqual(D.edgePieces(p, "left", W, H, E)[0], { shape: "rect", op: "add", x: 10, y: 100, w: 30, h: 50 });
  assert.deepEqual(D.edgePieces(p, "right", W, H, E)[0], { shape: "rect", op: "add", x: 960, y: 100, w: 30, h: 50 });
});

test("dock menu merge: mergeSpans — the dock and the menu (only the part out past the dock)", () => {
  const s = D.mergeSpans({ from: 300, to: 700, reach: 60 }, { a0: 350, a1: 650, depth: 260 }, 10);
  assert.deepEqual(s, [{ x0: 300, x1: 700, d: 50 }, { x0: 350, x1: 650, d: 250 }]);
  // still behind the dock (sliding out): only the dock
  assert.deepEqual(D.mergeSpans({ from: 300, to: 700, reach: 60 }, { a0: 350, a1: 650, depth: 40 }, 10), [{ x0: 300, x1: 700, d: 50 }]);
  assert.deepEqual(D.mergeSpans(null, { a0: 0, a1: 1, depth: 5 }, 0), []);
});

test("dropAction: a folder's cell — near side nothing, middle into it, far side a move past it", () => {
    const kinds = { 1: "folder", 2: "app", 3: "folder", "-1": "app" };
    const at = n => kinds[n];
    assert.deepEqual(D.dropAction(0.4, at, true), { kind: "none", by: 0 });
    assert.deepEqual(D.dropAction(0.6, at, true), { kind: "none", by: 0 });     // (near side of the next folder: still)
    for (const f of [0.75, 1.0, 1.25]) assert.deepEqual(D.dropAction(f, at, true), { kind: "fold", by: 1 }, String(f));
    assert.deepEqual(D.dropAction(1.4, at, true), { kind: "move", by: 1 });     // (just past it: between it and the next)
    assert.deepEqual(D.dropAction(2.0, at, true), { kind: "move", by: 2 });
    assert.deepEqual(D.dropAction(2.6, at, true), { kind: "move", by: 2 });     // (near side of a farther folder: the place before it)
    assert.deepEqual(D.dropAction(3.1, at, true), { kind: "fold", by: 3 });
    assert.deepEqual(D.dropAction(-1, at, true), { kind: "move", by: -1 });
    assert.deepEqual(D.dropAction(1, at, false), { kind: "move", by: 1 });      // (a folder dragged onto a folder: a move)
});

test("moveInFolder: an app to another place in its folder; others left as they are", () => {
    const f = { Game: ["a", "b", "c"], Work: ["x"] };
    assert.deepEqual(D.moveInFolder(f, "Game", "a", 2), { Game: ["b", "c", "a"], Work: ["x"] });
    assert.deepEqual(D.moveInFolder(f, "Game", "c", 0), { Game: ["c", "a", "b"], Work: ["x"] });
    assert.deepEqual(D.moveInFolder(f, "Game", "c", 99), { Game: ["a", "b", "c"], Work: ["x"] });
    assert.deepEqual(D.moveInFolder(f, "Game", "zz", 0), f);
    assert.deepEqual(D.moveInFolder(f, "None", "a", 0), f);
    assert.deepEqual(f.Game, ["a", "b", "c"]);   // (not changed in place)
});

test("dockSlotAt: a point over the dock → the gap it falls in (0 = before the first cell); off the dock → -1", () => {
    // bottom dock on a 1000×600 screen: drawn from 300 to 500 along, 60 deep; 4 cells of 44 from 306
    const span = { from: 300, to: 500, reach: 60, edge: "bottom", step: 44, ids: ["a", "b", "c", "d"] };
    assert.equal(D.dockSlotAt(span, 300, 580, 1000, 600), 0);
    assert.equal(D.dockSlotAt(span, 330, 580, 1000, 600), 1);    // (past the first cell's middle)
    assert.equal(D.dockSlotAt(span, 400, 580, 1000, 600), 2);
    assert.equal(D.dockSlotAt(span, 499, 580, 1000, 600), 4);
    assert.equal(D.dockSlotAt(span, 400, 400, 1000, 600), -1);   // (above the dock)
    assert.equal(D.dockSlotAt(span, 100, 580, 1000, 600), -1);   // (beside it)
    // left dock: along y, depth from x = 0
    const left = Object.assign({}, span, { edge: "left" });
    assert.equal(D.dockSlotAt(left, 20, 400, 1000, 600), 2);
    assert.equal(D.dockSlotAt(left, 200, 400, 1000, 600), -1);
    assert.equal(D.dockSlotAt(null, 0, 0, 1, 1), -1);
});

test("outOfFolder: an app dragged from its folder onto the dock is pinned at that place", () => {
    const pinned = ["a", "folder:G", "b"], folders = { G: ["x", "y"] };
    // dock drawn: launcher, a, the folder, b, a running app r
    const ids = ["launcher", "a", "folder:G", "b", "r"];
    assert.deepEqual(D.outOfFolder(pinned, folders, "x", ids, 1), { pinned: ["x", "a", "folder:G", "b"], folders: { G: ["y"] } });
    assert.deepEqual(D.outOfFolder(pinned, folders, "x", ids, 0), { pinned: ["x", "a", "folder:G", "b"], folders: { G: ["y"] } });
    assert.deepEqual(D.outOfFolder(pinned, folders, "x", ids, 3), { pinned: ["a", "folder:G", "x", "b"], folders: { G: ["y"] } });
    assert.deepEqual(D.outOfFolder(pinned, folders, "x", ids, 5), { pinned: ["a", "folder:G", "b", "x"], folders: { G: ["y"] } });
    // the last app out: the folder goes
    assert.deepEqual(D.outOfFolder(pinned, { G: ["x"] }, "x", ids, 1), { pinned: ["x", "a", "b"], folders: {} });
    // not in a folder: nothing changes
    assert.deepEqual(D.outOfFolder(pinned, folders, "q", ids, 1), { pinned, folders });
});

// 6.155.3: opening a folder popup (or dock menu) on one screen must not reveal auto-hidden docks on other screens
test("Dock.qml: dockmenu / dockpopup only holds open the dock of panelScreen", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const src = fs.readFileSync(path.join(__dirname, "..", "modules", "dock", "Dock.qml"), "utf8");
    const line = src.split("\n").find(l => l.includes("property bool wantShown:"));
    assert.ok(line, "wantShown line found");
    assert.match(line, /\(ShellState\.openPanel === "dockmenu" \|\| ShellState\.openPanel === "dockpopup"\) && ShellState\.panelScreen ===/);
});
