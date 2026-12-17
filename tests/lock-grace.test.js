"use strict";
// Lock grace (6.128): right after the screen locked by itself (idle), input unlocks it without the
// password for idle.lockGrace seconds. A lock asked for (shortcut, menu, loginctl), one before sleep or
// after waking never has one.
const test = require("node:test");
const assert = require("node:assert");
const LK = require("../lib/lock.js");

test("graceUntil: only an idle lock, only a sane number of seconds", () => {
    assert.equal(LK.graceUntil("idle", 1000, 10), 11000);
    assert.equal(LK.graceUntil("", 1000, 10), 0, "locked by hand");
    assert.equal(LK.graceUntil("sleep", 1000, 10), 0);
    assert.equal(LK.graceUntil("idle", 1000, 0), 0, "off");
    assert.equal(LK.graceUntil("idle", 1000, -5), 0);
    assert.equal(LK.graceUntil("idle", 1000, "x"), 0);
    assert.equal(LK.graceUntil("idle", 1000, 600), 1000 + LK.GRACE_MAX * 1000, "capped");
    assert.deepEqual(LK.GRACE_CHOICES, [0, 5, 10, 30, 60]);
});

test("graceLeft: whole seconds left, 0 once over", () => {
    assert.equal(LK.graceLeft(11000, 1000), 10);
    assert.equal(LK.graceLeft(11000, 10500), 1);
    assert.equal(LK.graceLeft(11000, 11000), 0);
    assert.equal(LK.graceLeft(0, 5), 0);
});

test("graceMoved: the pointer counts once it really moved (not where it was when the lock came up)", () => {
    assert.equal(LK.graceMoved(null, { x: 5, y: 5 }), false);
    assert.equal(LK.graceMoved({ x: 100, y: 100 }, { x: 103, y: 98 }), false);
    assert.equal(LK.graceMoved({ x: 100, y: 100 }, { x: 130, y: 100 }), true);
});
