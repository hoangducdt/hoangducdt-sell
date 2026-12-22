const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/breaks.js");
const M = 60000;

test("settings: minutes per kind, 0 = off, odd values to off", () => {
    assert.deepEqual(B.settings({ eyes: 20, stand: "x", water: -5 }), { eyes: 20, stand: 0, water: 0 });
    assert.deepEqual(B.settings(null), { eyes: 0, stand: 0, water: 0 });
});

test("due: each kind after its own minutes since its last reminder (or since the start)", () => {
    const cfg = { eyes: 20, stand: 60, water: 0 };
    const last = { eyes: 0, stand: 0, water: 0 };
    assert.deepEqual(B.due(last, 19 * M, cfg), []);
    assert.deepEqual(B.due(last, 20 * M, cfg), ["eyes"]);
    assert.deepEqual(B.due({ eyes: 45 * M, stand: 0 }, 60 * M, cfg), ["stand"]);
});

test("afterBreak / afterRemind: an idle spell resets every count; a reminder resets its own", () => {
    assert.deepEqual(B.afterBreak(77), { eyes: 77, stand: 77, water: 77 });
    assert.deepEqual(B.afterRemind({ eyes: 1, stand: 2, water: 3 }, ["stand"], 99), { eyes: 1, stand: 99, water: 3 });
});

test("6.21.1 overlaySeconds: the longest of the kinds due (eyes 20 s, stand 60 s, water 15 s), clamped", () => {
    assert.equal(B.overlaySeconds(["eyes"]), 20);
    assert.equal(B.overlaySeconds(["water", "stand"]), 60);
    assert.equal(B.overlaySeconds(["eyes"], { eyes: 45 }), 45);
    assert.equal(B.overlaySeconds(["eyes"], { eyes: 9999 }), 600);
    assert.equal(B.overlaySeconds(["eyes"], { eyes: "x" }), 20);
    assert.equal(B.overlaySeconds([]), 0);
});

test("6.21.1 postpone: the kinds come back due after N minutes, the others untouched", () => {
    const cfg = { eyes: 20, stand: 60, water: 30 };
    const last = B.postpone({ eyes: 0, stand: 0, water: 0 }, ["eyes"], 20 * M, 5, cfg);
    assert.deepEqual(B.due(last, 24 * M, cfg), []);
    assert.deepEqual(B.due(last, 25 * M, cfg), ["eyes"]);
    assert.equal(last.water, 0);
});

test("6.21.1 countdown: m:ss", () => {
    assert.equal(B.countdown(65), "1:05");
    assert.equal(B.countdown(9), "0:09");
    assert.equal(B.countdown(-3), "0:00");
});

test("the eye reminder names the length that is set, not a fixed one (audit 12 R4#1)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const q = fs.readFileSync(path.join(__dirname, "../services/Breaks.qml"), "utf8");
    assert.doesNotMatch(q, /trong \d+ giây/);
    assert.match(q, /trong %1 giây\."\)\.arg\(B\.overlaySeconds\(\["eyes"\]/);
});
