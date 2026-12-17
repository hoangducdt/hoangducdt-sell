// 6.42: drawer groups on the bar — a "drawer-N" module that holds other modules behind a button
// (click, or hover when set, to open; open at start by default). Config barDrawers: [{ id, icon,
// modules, open, hover }].
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/bardrawer.js");

test("normalize: valid ids once, icon / modules checked, no drawer inside a drawer, defaults", () => {
    const l = D.normalize([
        { id: "drawer-1", icon: "apps", modules: ["tray", "tray", "drawer-2", "Bad!", "volume"], open: false, hover: true },
        { id: "drawer-1", modules: [] },
        { id: "x", modules: [] },
        { id: "drawer-2", icon: "Bad Icon", modules: "tray" },
        null
    ]);
    assert.deepEqual(l, [
        { id: "drawer-1", icon: "apps", modules: ["tray", "volume"], open: false, hover: true },
        { id: "drawer-2", icon: "more_horiz", modules: [], open: true, hover: false }
    ]);
    assert.deepEqual(D.normalize("junk"), []);
    assert.equal(D.normalize(Array.from({ length: 12 }, (_, i) => ({ id: "drawer-" + (i + 1) }))).length, 8);
});

test("newId: the first free drawer-N", () => {
    assert.equal(D.newId([]), "drawer-1");
    assert.equal(D.newId([{ id: "drawer-1" }, { id: "drawer-3" }]), "drawer-2");
});

test("addModule: taken out of the bar groups and of other drawers, appended here", () => {
    const drawers = [{ id: "drawer-1", modules: ["tray"] }, { id: "drawer-2", modules: ["volume"] }];
    const groups = { left: ["actions"], center: [], right: ["volume", "network", "drawer-1"] };
    const r = D.addModule(drawers, groups, "drawer-1", "volume");
    assert.deepEqual(r.drawers.map(d => d.modules), [["tray", "volume"], []]);
    assert.deepEqual(r.groups.right, ["network", "drawer-1"]);
    assert.deepEqual(D.addModule(drawers, groups, "drawer-1", "drawer-2").drawers, D.normalize(drawers), "no drawer in a drawer");
});

test("removeModule / remove: a drawer removed gives its modules back in its place on the bar", () => {
    const drawers = [{ id: "drawer-1", modules: ["tray", "volume"] }];
    assert.deepEqual(D.removeModule(drawers, "drawer-1", "tray")[0].modules, ["volume"]);
    const r = D.remove(drawers, { left: [], center: [], right: ["network", "drawer-1", "control"] }, "drawer-1");
    assert.deepEqual(r.drawers, []);
    assert.deepEqual(r.groups.right, ["network", "tray", "volume", "control"]);
});

test("used: the modules held in drawers (left out of the bar's 'add' chips)", () => {
    assert.deepEqual(D.used([{ id: "drawer-1", modules: ["tray"] }, { id: "drawer-2", modules: ["volume"] }]).sort(), ["tray", "volume"]);
});
