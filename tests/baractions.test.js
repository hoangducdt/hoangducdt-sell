// 6.57: the user's own mouse actions on any bar module (config bar.actions.<module>).
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/baractions.js");

const all = { clock: { left: "foot", right: " ", middle: "x", scrollUp: "up", scrollDown: "" }, empty: {} };

test("of: only non-blank string commands of known slots", () => {
    assert.deepEqual(A.of(all, "clock"), { left: "foot", middle: "x", scrollUp: "up" });
    assert.deepEqual(A.of(all, "empty"), {});
    assert.deepEqual(A.of(all, "nope"), {});
    assert.deepEqual(A.of(null, "clock"), {});
    assert.deepEqual(A.of({ c: { left: 3, bogus: "y" } }, "c"), {});
});

test("buttons: which mouse buttons the overlay must take (Qt flags: left 1, right 2, middle 4)", () => {
    assert.equal(A.buttons({ left: "a", middle: "b" }), 1 | 4);
    assert.equal(A.buttons({ right: "a" }), 2);
    assert.equal(A.buttons({ scrollUp: "a" }), 0);
    assert.equal(A.hasWheel({ scrollDown: "a" }), true);
    assert.equal(A.hasWheel({ left: "a" }), false);
});

test("command: button / wheel delta → argv, null when that slot has none", () => {
    const s = { left: "foot", scrollUp: "up" };
    assert.deepEqual(A.command(s, "button", 1), ["sh", "-c", "foot"]);
    assert.equal(A.command(s, "button", 2), null);
    assert.deepEqual(A.command(s, "wheel", 120), ["sh", "-c", "up"]);
    assert.equal(A.command(s, "wheel", -120), null);
    assert.equal(A.command(s, "wheel", 0), null);
});

test("set: one slot changed, blank removes it, an emptied module dropped", () => {
    assert.deepEqual(A.set({}, "clock", "left", "foot"), { clock: { left: "foot" } });
    assert.deepEqual(A.set({ clock: { left: "foot" } }, "clock", "left", "  "), {});
    assert.deepEqual(A.set({ clock: { left: "a", right: "b" } }, "clock", "left", ""), { clock: { right: "b" } });
    const src = { clock: { left: "a" } };
    A.set(src, "clock", "right", "b");
    assert.deepEqual(src, { clock: { left: "a" } }, "input left untouched");
});
