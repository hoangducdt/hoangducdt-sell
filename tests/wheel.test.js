const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/wheel.js");

test("delta: a touchpad's pixel delta when it carries more, else half the wheel angle (one notch = 60)", () => {
    assert.equal(W.delta(0, 120), 60);
    assert.equal(W.delta(0, -120), -60);
    assert.equal(W.delta(14, 0), 14);
    assert.equal(W.delta(3, 120), 60);
});

test("wants: only when there is room that way — at an edge (or nothing to scroll) the outer panel gets the wheel", () => {
    assert.equal(W.wants(0, 500, 60), false);
    assert.equal(W.wants(0, 500, -60), true);
    assert.equal(W.wants(500, 500, -60), false);
    assert.equal(W.wants(250, 500, 60), true);
    assert.equal(W.wants(0, 0, -60), false);
    assert.equal(W.wants(0.4, 500, 60), false);
});

test("velocity: notches add up, the old speed fades within ~0.2 s, capped", () => {
    const v1 = W.velocity(0, 16, 60, 10, 5000);
    assert.equal(v1, 600);
    const v2 = W.velocity(v1, 16, 60, 10, 5000);
    assert.ok(v2 > 1100 && v2 < 1200, String(v2));
    const late = W.velocity(v1, 1000, 60, 10, 5000);
    assert.ok(Math.abs(late - 600) < 5, String(late));
    assert.equal(W.velocity(4900, 1, 200, 10, 5000), 5000);
    assert.ok(W.velocity(600, 16, -60, 10, 5000) < 0);
});
