// 6.46: the bar's look chip — click: light / dark; scroll: through a quick list of colour palettes
// and saved presets (bar.theme.items; empty = every built-in palette); right click: Appearance.
const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../lib/quicklook.js");

const PAL = ["catppuccin", "nord", "gruvbox"];
const PRE = [{ name: "Work", file: "/c/presets/work.json" }, { name: "Night", file: "/c/presets/night.json" }];

test("items: chosen entries that still exist, in order, once; empty → every palette", () => {
    assert.deepEqual(Q.items(["palette:nord", "preset:work.json", "palette:gone", "preset:none.json", "palette:nord", "junk"], PAL, PRE),
        [{ kind: "palette", id: "nord" }, { kind: "preset", id: "work.json", file: "/c/presets/work.json", name: "Work" }]);
    assert.deepEqual(Q.items([], PAL, PRE).map(i => i.id), PAL);
    assert.deepEqual(Q.items(null, PAL, PRE).map(i => i.id), PAL);
});

test("current: the palette in use (colour source preset) or the preset applied last; else -1", () => {
    const list = Q.items(["palette:nord", "preset:work.json"], PAL, PRE);
    assert.equal(Q.current(list, { colorSource: "preset", preset: "nord" }, ""), 0);
    assert.equal(Q.current(list, { colorSource: "wallpaper", preset: "nord" }, "work.json"), 1);
    assert.equal(Q.current(list, { colorSource: "wallpaper" }, ""), -1);
});

test("step: wraps around; from nothing, up → first, down → last", () => {
    assert.equal(Q.step(3, 2, 1), 0);
    assert.equal(Q.step(3, 0, -1), 2);
    assert.equal(Q.step(3, -1, 1), 0);
    assert.equal(Q.step(3, -1, -1), 2);
    assert.equal(Q.step(0, -1, 1), -1);
});

test("toggleMode / key", () => {
    assert.equal(Q.toggleMode("dark"), "light");
    assert.equal(Q.toggleMode("light"), "dark");
    assert.equal(Q.toggleMode(undefined), "light");
    assert.equal(Q.key({ kind: "preset", id: "a.json" }), "preset:a.json");
});
