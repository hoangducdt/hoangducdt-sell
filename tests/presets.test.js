const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/presets.js");

test("makePreset copies the user config without secrets", () => {
    const user = { appearance: { style: "glass" }, bar: { position: "top" }, ai: { keys: { openai: "sk-x" } } };
    const p = P.makePreset(user, "Kính tối", 1000);
    assert.equal(p.name, "Kính tối");
    assert.equal(p.created, 1000);
    assert.deepEqual(p.config.appearance, { style: "glass" });
    assert.equal(p.config.ai, undefined);
    user.appearance.style = "flat";
    assert.equal(p.config.appearance.style, "glass");   // deep copy
});

test("applyPreset replaces the preset's sections and keeps the rest (and secrets)", () => {
    const user = { appearance: { style: "flat", mode: "light" }, dock: { iconSize: 30 }, ai: { keys: { a: 1 } } };
    const out = P.applyPreset(user, { name: "x", config: { appearance: { style: "glass" }, ai: { keys: { a: 2 } } } });
    assert.deepEqual(out.appearance, { style: "glass" });
    assert.deepEqual(out.dock, { iconSize: 30 });
    assert.deepEqual(out.ai, { keys: { a: 1 } });
});

test("applyPreset rejects junk", () => {
    assert.equal(P.applyPreset({ a: 1 }, null), null);
    assert.equal(P.applyPreset({ a: 1 }, { config: [] }), null);
    assert.equal(P.applyPreset({ a: 1 }, { name: "x" }), null);
});

test("fileName makes a safe file name", () => {
    assert.equal(P.fileName("Kính tối / v2"), "kinh-toi-v2.json");
    assert.equal(P.fileName("   "), "preset.json");
    assert.equal(P.fileName("../../etc"), "etc.json");
});
