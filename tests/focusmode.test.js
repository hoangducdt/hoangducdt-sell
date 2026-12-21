"use strict";
const test = require("node:test");
const assert = require("node:assert");
const G = require("../lib/gamemode.js");

test("focus settings: everything on unless switched off", () => {
    assert.deepEqual(G.focusSettings(undefined), { hideBars: true, pomodoro: true, endWithPomodoro: true });
    assert.deepEqual(G.focusSettings({ hideBars: false, pomodoro: false, endWithPomodoro: false }), { hideBars: false, pomodoro: false, endWithPomodoro: false });
    assert.deepEqual(G.focusSettings({ hideBars: "no" }), { hideBars: true, pomodoro: true, endWithPomodoro: true });
});

test("focus enter / leave: DND on, back as it was; a change made meanwhile stays the user's", () => {
    const s = G.focusEnter({ dnd: false }, {});
    assert.deepEqual(s, { before: { dnd: false }, applied: { dnd: true }, hideBars: true, pomodoro: true, endWithPomodoro: true });
    assert.deepEqual(G.focusLeave(s, { dnd: true }), { dnd: false });
    assert.deepEqual(G.focusLeave(s, { dnd: false }), {}, "turned off by hand meanwhile: left alone");
    assert.deepEqual(G.focusLeave(G.focusEnter({ dnd: true }, {}), { dnd: true }), { dnd: true });
    assert.equal(G.focusEnter({ dnd: false }, { hideBars: false }).hideBars, false);
});

test("focus state file: round trip, broken text → off", () => {
    const s = G.focusEnter({ dnd: false }, { pomodoro: false });
    assert.deepEqual(G.focusParse(G.serialize(s)), s);
    for (const t of ["", "{", "null", '{"before":{"dnd":1},"applied":{"dnd":true}}', '{"before":{"dnd":false}}'])
        assert.equal(G.focusParse(t), null, t);
    assert.equal(G.focusParse(G.serialize(G.enter({ dnd: false, caffeine: false, profile: "" }, {}))), null);
    assert.equal(G.parse(G.serialize(s)), null);
});

test("hand over: leaving one mode while the other is on keeps DND and passes the original value on", () => {
    const focus = G.focusEnter({ dnd: false }, {});
    const game = G.enter({ dnd: true, caffeine: false, profile: "balanced" }, { performance: true });
    const h = G.handOver(focus, game, { dnd: true });
    assert.deepEqual(h.restore, {});
    assert.equal(h.other.before.dnd, false);
    assert.equal(game.before.dnd, true, "input not changed");
    assert.equal(G.leave(h.other, { dnd: true, caffeine: true, profile: "performance" }).dnd, false);
    assert.deepEqual(G.handOver(focus, null, { dnd: true }), { restore: { dnd: false }, other: null });
});
