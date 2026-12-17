// 6.45: scroll options for volume / brightness — a ceiling over 100 %, the step, sinks left out,
// reversed scrolling, volume in dB, a minimum brightness.
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../lib/volprefs.js");

test("audio: defaults; ceiling 100–150 %, step 1–20 %, odd values back to the defaults", () => {
    assert.deepEqual(V.audio(null), { max: 1, step: 0.05, invert: false, db: false, ignored: [] });
    assert.deepEqual(V.audio({ maxPct: 150, stepPct: 2, invertScroll: true, showDb: true, ignoredSinks: ["a", 3, "a", "b"] }),
        { max: 1.5, step: 0.02, invert: true, db: true, ignored: ["a", "b"] });
    assert.deepEqual(V.audio({ maxPct: 500, stepPct: 0 }), V.audio(null));
});

test("stepTo: one wheel notch / key press, kept within 0..max; past max only by hand (never pulled back)", () => {
    const a = V.audio({ maxPct: 120, stepPct: 5 });
    assert.equal(V.stepTo(0.5, 1, a), 0.55);
    assert.equal(V.stepTo(1.18, 1, a), 1.2);
    assert.equal(V.stepTo(0.02, -1, a), 0);
    assert.equal(V.stepTo(1.4, 1, a), 1.4, "set higher elsewhere: up does not lower it");
    assert.equal(V.stepTo(0.5, 1, V.audio({ invertScroll: true }), true), 0.45, "a reversed wheel");
    assert.equal(V.stepTo(0.5, 1, V.audio({ invertScroll: true })), 0.55, "keys are never reversed");
});

test("label: percent, or dB of the cubic volume; muted / silent", () => {
    assert.equal(V.label(0.4, false, V.audio(null)), "40%");
    assert.equal(V.label(0.4, false, V.audio({ showDb: true })), "-23.9 dB");
    assert.equal(V.label(1, false, V.audio({ showDb: true })), "0.0 dB");
    assert.equal(V.label(0, false, V.audio({ showDb: true })), "-∞ dB");
    assert.equal(V.label(0.4, true, V.audio(null)), "Mute");
});

test("outputs: the sinks left out are not listed (by node name)", () => {
    assert.deepEqual(V.outputs([{ name: "a" }, { name: "hdmi" }], ["hdmi"]).map(n => n.name), ["a"]);
    assert.deepEqual(V.outputs(null, ["x"]), []);
});

test("brightness: step 1–20 %, minimum 1–50 %; clamp keeps within min..100", () => {
    assert.deepEqual(V.bright(null), { step: 5, min: 1 });
    const b = V.bright({ stepPct: 10, minPct: 15 });
    assert.deepEqual(b, { step: 10, min: 15 });
    assert.equal(V.clampBright(5, b), 15);
    assert.equal(V.clampBright(120, b), 100);
});
