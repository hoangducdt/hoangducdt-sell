"use strict";
// Command palette (5.56): the launcher's ">" mode also finds niri actions (a fixed list — nothing typed
// is ever run) and Settings rows (lib/settingsindex.js), each with where it comes from.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const L = require("../lib/launcher.js");
const SI = require("../lib/settingsindex.js");
const I = require("../lib/i18n.js");
const B = require("../lib/binds.js");

test("niri actions: a fixed list of plain action names, every label translated", () => {
    assert.ok(L.NIRI_ACTIONS.length >= 10);
    const ids = new Set();
    for (const a of L.NIRI_ACTIONS) {
        assert.match(a.action, /^[a-z]+(-[a-z]+)*$/, a.action);
        assert.ok(!ids.has(a.action), "twice: " + a.action);
        ids.add(a.action);
        assert.ok(a.icon, a.action);
        // (labels: lib/binds.js NIRI — the shortcuts page's own words, translated there)
        assert.ok(B.NIRI[a.action], "no label in lib/binds.js NIRI: " + a.action);
        assert.ok(I.DICT[B.NIRI[a.action]], "no en/zh for: " + B.NIRI[a.action]);
    }
    // every one is an action the shell's own niri config already uses (known to exist in niri)
    const kdl = ["assets", "niri", "lib"].map(d => path.join(__dirname, "..", d)).filter(fs.existsSync)
        .flatMap(function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]); })
        .filter(f => /\.(kdl|js)$/.test(f) && !/launcher\.js$/.test(f)).map(f => fs.readFileSync(f, "utf8")).join("\n");
    for (const a of L.NIRI_ACTIONS) assert.ok(kdl.includes(a.action), "not seen in niri config: " + a.action);
});

test("settings rows for the palette: one per page / row, page and section as the subtitle", () => {
    const e = [{ page: "Chung", icon: "s", title: "Chung", desc: "", section: "" }, { page: "Chung", icon: "s", title: "Chung", desc: "", section: "" },
        { page: "Chung", icon: "s", title: "Ngôn ngữ", desc: "", section: "Chung" }, { page: "Âm thanh", icon: "a", title: "Ngôn ngữ", desc: "x", section: "" }];
    const tr = s => "<" + s + ">";
    const out = L.paletteSettings(e, tr);
    assert.equal(out.length, 3);
    assert.deepEqual(out[0], { title: "<Chung>", subtitle: "<Cài đặt>", icon: "s", query: "<Chung>", page: "Chung" });
    assert.deepEqual(out[1], { title: "<Ngôn ngữ>", subtitle: "<Cài đặt> › <Chung> › <Chung>", icon: "s", query: "<Ngôn ngữ>", page: "Chung" });
    assert.equal(out[2].subtitle, "<Cài đặt> › <Âm thanh>");
    assert.ok(L.paletteSettings(SI.ENTRIES, s => s).length > 50);
});

test("the shortcut of an action from the niri binds (first one wins, none → empty)", () => {
    const binds = [{ key: "Mod+O", action: "toggle-overview" }, { key: "Mod+Shift+O", action: "toggle-overview" }, { key: "Mod+Q", action: "close-window" },
        { key: "Mod+F", action: "fullscreen-window extra" }];
    assert.equal(L.bindKeyFor(binds, "toggle-overview"), "Mod+O");
    assert.equal(L.bindKeyFor(binds, "close-window"), "Mod+Q");
    assert.equal(L.bindKeyFor(binds, "fullscreen-window"), "Mod+F");
    assert.equal(L.bindKeyFor(binds, "center-column"), "");
    assert.equal(L.bindKeyFor(null, "close-window"), "");
});
