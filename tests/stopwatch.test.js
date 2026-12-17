// 6.22: stopwatch with laps (end-timestamp based like the countdown: survives suspend, no ticking needed)
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/stopwatch.js");

test("start / pause / resume: elapsed counts only running time", () => {
    let s = S.start(S.initial(), 1000);
    assert.equal(S.elapsed(s, 4000), 3000);
    s = S.pause(s, 5000);
    assert.equal(S.elapsed(s, 9000), 4000);
    s = S.start(s, 10000);
    assert.equal(S.elapsed(s, 11000), 5000);
    assert.equal(S.elapsed(S.initial(), 99), 0);
});

test("lap: total and split, newest first; reset clears all", () => {
    let s = S.start(S.initial(), 0);
    s = S.lap(s, 1500);
    s = S.lap(s, 4000);
    assert.deepEqual(s.laps, [{ n: 2, total: 4000, split: 2500 }, { n: 1, total: 1500, split: 1500 }]);
    assert.deepEqual(S.reset(), S.initial());
    assert.equal(S.lap(S.initial(), 5).laps.length, 0);   // not running: no lap
});

test("fmt: m:ss.cc, h:mm:ss.cc past an hour", () => {
    assert.equal(S.fmt(0), "0:00.00");
    assert.equal(S.fmt(61230), "1:01.23");
    assert.equal(S.fmt(3723450), "1:02:03.45");
});
