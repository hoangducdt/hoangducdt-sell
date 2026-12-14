const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/iconpick.js");
const M = require("../lib/materialicons.js");

const idx = P.index(M.CATS, M.ICONS);

test("index: every Material Symbols name once, in its categories; the usual ones are there", () => {
    assert.ok(idx.names.length > 3500, "the full set, not a sample: " + idx.names.length);
    assert.equal(new Set(idx.names).size, idx.names.length);
    for (const n of ["terminal", "volume_up", "battery_full", "wifi", "thermostat", "memory", "delete", "settings", "home"])
        assert.ok(idx.names.includes(n), n);
    assert.ok(idx.byCat.media.includes("volume_up"));
    for (const n of idx.names) assert.match(n, /^[a-z0-9_]{1,64}$/, "a name lib/custommods.js accepts: " + n);
});

test("search: by part of the name, best matches first", () => {
    const r = P.search(idx, "volume", "all");
    assert.ok(r[0].startsWith("volume"), r[0]);
    assert.ok(r.every(n => n.includes("volume")));
    assert.deepEqual(P.search(idx, "wifi", "all").slice(0, 1), ["wifi"], "an exact name comes first");
    assert.ok(P.search(idx, "volume up", "all").includes("volume_up"), "words in any order, spaces for _");
});

test("search: Vietnamese and everyday words find icons without the exact name", () => {
    assert.ok(P.search(idx, "âm lượng", "all").includes("volume_up"));
    assert.ok(P.search(idx, "pin", "all").includes("battery_full"));
    assert.ok(P.search(idx, "nhiệt độ", "all").includes("thermostat"));
    assert.ok(P.search(idx, "thùng rác", "all").includes("delete"));
    assert.ok(P.search(idx, "cài đặt", "all").includes("settings"));
    assert.ok(P.search(idx, "trash", "all").includes("delete"));
    assert.ok(P.search(idx, "cpu", "all").includes("memory"));
    assert.ok(P.search(idx, "nhiet do", "all").includes("thermostat"), "without diacritics too");
});

test("search: category filter, empty query lists the category, unknown words give nothing", () => {
    const media = P.search(idx, "", "media");
    assert.deepEqual(media, idx.byCat.media);
    assert.ok(P.search(idx, "volume", "media").every(n => idx.byCat.media.includes(n)));
    assert.equal(P.search(idx, "", "all").length, idx.names.length);
    assert.deepEqual(P.search(idx, "zzqqxx", "all"), []);
    assert.deepEqual(P.search(idx, "", "no-such-cat"), []);
});

test("valid: only a name in the set", () => {
    assert.equal(P.valid(idx, "terminal"), true);
    assert.equal(P.valid(idx, "Terminal"), false);
    assert.equal(P.valid(idx, "no_such_icon_x"), false);
});

test("custommods: every real icon name is kept (the longest is 43 characters)", () => {
    const C = require("../lib/custommods.js");
    const long = "signal_cellular_connected_no_internet_0_bar";
    assert.ok(P.valid(idx, long));
    assert.equal(C.normalize([{ id: "custom-a", icon: long, command: "true" }])[0].icon, long);
});
