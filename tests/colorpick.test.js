const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/colorpick.js");

test("hsv ↔ hex round-trip", () => {
    assert.equal(C.hsvToHex(0, 1, 1), "#ff0000");
    assert.equal(C.hsvToHex(120, 1, 1), "#00ff00");
    assert.equal(C.hsvToHex(240, 1, 0.5), "#000080");
    assert.equal(C.hsvToHex(0, 0, 1), "#ffffff");
    const h = C.hexToHsv("#3366cc");
    assert.equal(C.hsvToHex(h.h, h.s, h.v), "#3366cc");
    assert.deepEqual(C.hexToHsv("nope"), null);
});

test("normHex accepts #abc, abc, #AABBCC; rejects junk", () => {
    assert.equal(C.normHex("#abc"), "#aabbcc");
    assert.equal(C.normHex("ABCDEF"), "#abcdef");
    assert.equal(C.normHex(" #12345G "), null);
});

test("filterThemes matches label or key, accent-insensitive", () => {
    const items = [{ key: "dracula", label: "Dracula" }, { key: "rosepine", label: "Rosé Pine" }, { key: "nord", label: "Nord" }];
    assert.deepEqual(C.filterThemes(items, "rose").map(i => i.key), ["rosepine"]);
    assert.deepEqual(C.filterThemes(items, "").length, 3);
    assert.deepEqual(C.filterThemes(items, "DRA").map(i => i.key), ["dracula"]);
});

test("userThemeKey slugs names and avoids collisions", () => {
    assert.equal(C.userThemeKey("My Theme!", {}), "user-my-theme");
    assert.equal(C.userThemeKey("My Theme", { "user-my-theme": {} }), "user-my-theme-2");
    assert.equal(C.userThemeKey("", {}), "user-theme");
});

test("theme search and keys fold đ like the other searches (5.66)", () => {
    const items = [{ label: "Đỏ đậm", key: "red" }, { label: "Xanh", key: "blue" }];
    assert.deepEqual(C.filterThemes(items, "do dam").map(i => i.key), ["red"]);
    assert.deepEqual(C.filterThemes(items, "ĐỎ").map(i => i.key), ["red"]);
    assert.equal(C.userThemeKey("Đen đá", []), "user-den-da");
});
