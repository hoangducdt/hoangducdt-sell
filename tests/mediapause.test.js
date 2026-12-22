const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/mediapause.js");
const on = { pause: true, resume: true };
const pl = (a, b) => [{ key: "a", playing: a }, { key: "b", playing: b }];
const run = (evs, o) => { let st = P.START; const out = []; for (const [ev, players] of evs) { const r = P.step(st, ev, players, o || on); st = r.st; out.push([r.pause, r.resume]); } return out; };

test("locking pauses what plays; unlocking resumes only that", () => {
    assert.deepEqual(run([["lock", pl(true, false)], ["players", pl(false, false)], ["unlock", pl(false, false)]]), [[["a"], []], [[], []], [[], ["a"]]]);
});
test("off: nothing is paused; resume off: nothing comes back", () => {
    assert.deepEqual(run([["lock", pl(true, true)], ["unlock", pl(true, true)]], { pause: false, resume: true }), [[[], []], [[], []]]);
    assert.deepEqual(run([["lock", pl(true, false)], ["unlock", pl(false, false)]], { pause: true, resume: false }), [[["a"], []], [[], []]]);
});
test("sleep with the lock: paused once, resumed at the unlock, not at the wake", () => {
    assert.deepEqual(run([["sleep", pl(true, false)], ["lock", pl(false, false)], ["wake", pl(false, false)], ["unlock", pl(false, false)]]), [[["a"], []], [[], []], [[], []], [[], ["a"]]]);
});
test("sleep without the lock: resumed at the wake", () => {
    assert.deepEqual(run([["sleep", pl(true, false)], ["wake", pl(false, false)]]), [[["a"], []], [[], ["a"]]]);
    assert.deepEqual(run([["wake", pl(true, false)]]), [[[], []]]);
});
test("started again on the lock screen, then paused by hand: not resumed", () => {
    assert.deepEqual(run([["lock", pl(true, false)], ["players", pl(true, false)], ["players", pl(false, false)], ["players", pl(true, false)], ["players", pl(false, false)], ["unlock", pl(false, false)]]).pop(), [[], []]);
});
test("the player still says 'playing' right after the pause: it stays on the list", () => {
    assert.deepEqual(run([["lock", pl(true, false)], ["players", pl(true, false)], ["players", pl(false, false)], ["unlock", pl(false, false)]]).pop(), [[], ["a"]]);
});
test("a player that is gone or already plays is left alone", () => {
    assert.deepEqual(run([["lock", pl(true, true)], ["players", pl(false, false)], ["unlock", [{ key: "a", playing: true }]]]).pop(), [[], []]);
});
