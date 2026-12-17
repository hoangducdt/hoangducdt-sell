"use strict";
// Notch / Dynamic Island bar (6.132): the centre group of a horizontal bar hangs from the screen edge
// (notch) or floats as a pill (island), whatever the style (6.132.1).
const test = require("node:test");
const assert = require("node:assert");
const I = require("../lib/island.js");

test("normalize: off / notch / island; anything else is off", () => {
    assert.deepEqual(I.MODES, ["off", "notch", "island"]);
    for (const m of I.MODES) assert.equal(I.normalize(m), m);
    for (const m of [undefined, null, "", "x", 3, "Notch"]) assert.equal(I.normalize(m), "off");
});

test("shapeOf: attached / pill / '' (as the style) for the centre group only", () => {
    const o = { vertical: false, framed: false, separate: true };
    assert.equal(I.shapeOf("notch", Object.assign({ styleAttached: false }, o)), "attached");
    assert.equal(I.shapeOf("notch", Object.assign({ styleAttached: true }, o)), "attached");
    assert.equal(I.shapeOf("island", Object.assign({ styleAttached: true }, o)), "pill");
    assert.equal(I.shapeOf("island", Object.assign({ styleAttached: false }, o)), "pill");
    assert.equal(I.shapeOf("off", Object.assign({ styleAttached: true }, o)), "");
});

test("shapeOf: a vertical bar, the screen frame or one continuous bar keep the style", () => {
    for (const bad of [{ vertical: true }, { framed: true }, { separate: false }]) {
        const o = Object.assign({ vertical: false, framed: false, separate: true, styleAttached: false }, bad);
        assert.equal(I.shapeOf("notch", o), "", JSON.stringify(bad));
        assert.equal(I.shapeOf("island", o), "", JSON.stringify(bad));
    }
});

test("active: the island behaviour (6.132.2) only where a shape applies", () => {
    const o = { vertical: false, framed: false, separate: true, styleAttached: false };
    assert.equal(I.active("notch", o), true);
    assert.equal(I.active("off", o), false);
    assert.equal(I.active("island", Object.assign({}, o, { vertical: true })), false);
});
