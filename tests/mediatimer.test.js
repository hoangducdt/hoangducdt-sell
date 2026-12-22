const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/mediatimer.js");

test("plan: 15 / 30 / 45 / 60 minutes, other values refused", () => {
    assert.deepEqual(T.PRESETS, [15, 30, 45, 60]);
    assert.deepEqual(T.plan(30, 1000), { mode: "time", endsAt: 1000 + 1800000 });
    for (const m of [0, -1, NaN, 25 * 60, "x"]) assert.equal(T.plan(m, 0), null);
});
const tr = (o) => Object.assign({ key: "p", track: "t1", playing: true, position: 100, length: 200, rate: 1 }, o);
test("end of the track: only for a player with a known length", () => {
    assert.deepEqual(T.trackPlan(tr()), { mode: "track", key: "p", track: "t1", left: 100 });
    assert.equal(T.trackPlan(tr({ length: 0 })), null);
    assert.equal(T.trackPlan(null), null);
});
test("step, time: counts down, fades in the last seconds, fires", () => {
    const p = T.plan(15, 0);
    assert.deepEqual(T.step(p, 0, null), { left: 900, fade: false, fire: false, plan: p });
    assert.deepEqual(T.step(p, 895000, null), { left: 5, fade: true, fire: false, plan: p });
    assert.equal(T.step(p, 900000, null).fire, true);
});
test("step, track: follows the position and the rate; waits while paused", () => {
    const p = T.trackPlan(tr());
    assert.equal(T.step(p, 0, tr({ position: 150 })).left, 50);
    assert.equal(T.step(p, 0, tr({ position: 100, rate: 2 })).left, 50);
    assert.equal(T.step(p, 0, tr({ position: 195, playing: false })).fade, false);
    assert.equal(T.step(p, 0, tr({ position: 195 })).fade, true);
    assert.equal(T.step(p, 0, tr({ position: 199.8 })).fire, true);
});
test("step, track: the next track began by itself → fire; skipped by hand → follow the new one", () => {
    const near = T.step(T.trackPlan(tr()), 0, tr({ position: 199 })).plan;
    assert.equal(T.step(near, 0, tr({ track: "t2", position: 0 })).fire, true);
    const r = T.step(T.trackPlan(tr()), 0, tr({ track: "t2", position: 0, length: 300 }));
    assert.equal(r.fire, false);
    assert.equal(r.plan.track, "t2");
    assert.equal(r.left, 300);
});
test("step, track: the player went away → the timer ends", () => {
    assert.deepEqual(T.step(T.trackPlan(tr()), 0, null), { left: 0, fade: false, fire: false, plan: null });
});
test("volumeAt: down to 0 over the fade, from the player's own volume", () => {
    assert.equal(T.volumeAt(0.8, T.FADE), 0.8);
    assert.equal(T.volumeAt(0.8, T.FADE / 2), 0.4);
    assert.equal(T.volumeAt(0.8, 0), 0);
    assert.equal(T.volumeAt(0.8, 99), 0.8);
});
test("nextTick: rare while nothing shows, each second in the panel, smooth in the fade", () => {
    const s = (left, fade) => ({ left, fade });
    assert.equal(T.nextTick(s(900, false), false, "time"), 60000);
    assert.equal(T.nextTick(s(40, false), false, "time"), (40 - T.FADE) * 1000);
    assert.equal(T.nextTick(s(900, false), true, "time"), 1000);
    assert.equal(T.nextTick(s(100, false), false, "track"), 5000);
    assert.equal(T.nextTick(s(12, false), false, "track"), 2000);
    assert.equal(T.nextTick(s(5, true), false, "time"), 250);
    assert.equal(T.nextTick(s(5, false), false, "track"), 5000, "paused near the end: no fast polling");
    assert.equal(T.nextTick(s(0.1, true), false, "time"), 100);
});
test("restore: a running time plan survives a shell restart, a stale or broken one does not", () => {
    assert.deepEqual(T.restore({ mode: "time", endsAt: 5000 }, 1000), { mode: "time", endsAt: 5000 });
    assert.equal(T.restore({ mode: "time", endsAt: 1000 }, 1000 + 6 * 60000), null);
    assert.equal(T.restore({ mode: "track", key: "p" }, 0), null);
    assert.equal(T.restore(null, 0), null);
    assert.equal(T.restore({ mode: "time", endsAt: 1e15 }, 0), null);
});
