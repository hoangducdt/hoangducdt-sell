// 6.2: keep the screen on for a while (it turns itself off), or while some app is open.
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/caffeine.js");

const T0 = 1_800_000_000_000;
const MIN = 60000;

test("minutesLeft: rounded up, 0 when no limit or past it", () => {
    assert.equal(C.minutesLeft(0, T0), 0);
    assert.equal(C.minutesLeft(T0 + 30 * MIN, T0), 30);
    assert.equal(C.minutesLeft(T0 + 29 * MIN + 1, T0), 30);
    assert.equal(C.minutesLeft(T0 - 1, T0), 0);
});

test("label: 45m, 1h, 1h20, empty without a limit", () => {
    assert.equal(C.label(0), "");
    assert.equal(C.label(45), "45m");
    assert.equal(C.label(60), "1h");
    assert.equal(C.label(80), "1h20");
    assert.equal(C.label(605), "10h05");
});

test("untilFor: minutes from now; 0 / not a number = no limit; capped at a day", () => {
    assert.equal(C.untilFor(30, T0), T0 + 30 * MIN);
    assert.equal(C.untilFor(0, T0), 0);
    assert.equal(C.untilFor("x", T0), 0);
    assert.equal(C.untilFor(5000, T0), T0 + 1440 * MIN);
});

test("scroll on the chip: ±15 min, down to nothing turns it off; no limit + down → an hour", () => {
    assert.deepEqual(C.scroll(T0 + 30 * MIN, T0, 1), { on: true, until: T0 + 45 * MIN });
    assert.deepEqual(C.scroll(T0 + 30 * MIN, T0, -1), { on: true, until: T0 + 15 * MIN });
    assert.deepEqual(C.scroll(T0 + 10 * MIN, T0, -1), { on: false, until: 0 });
    assert.deepEqual(C.scroll(0, T0, -1), { on: true, until: T0 + 60 * MIN });
    assert.deepEqual(C.scroll(0, T0, 1), { on: true, until: 0 });
    assert.deepEqual(C.scroll(T0 + 1430 * MIN, T0, 1), { on: true, until: T0 + 1440 * MIN });
});

test("autoWanted: an open window of a listed app (glob, any case); empty list = never", () => {
    assert.equal(C.autoWanted(["firefox", "org.gnome.Totem"], ["*totem"]), true);
    assert.equal(C.autoWanted(["firefox"], ["mpv", "vlc"]), false);
    assert.equal(C.autoWanted(["mpv"], []), false);
    assert.equal(C.autoWanted([], ["mpv"]), false);
    assert.equal(C.autoWanted(["mpv"], null), false);
});

test("DURATIONS: the choices offered (minutes; 0 = until turned off)", () => {
    assert.deepEqual(C.DURATIONS, [0, 15, 30, 60, 120]);
});
