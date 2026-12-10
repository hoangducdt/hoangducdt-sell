"use strict";
// Focus mode (5.54): Do not disturb + bar/dock hidden + a Pomodoro, put back when it ends — the
// same enter / leave as game mode (lib/gamemode.js), and the two modes hand shared keys over.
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
    // a game-mode file is not a focus file and the other way round
    assert.equal(G.focusParse(G.serialize(G.enter({ dnd: false, caffeine: false, profile: "" }, {}))), null);
    assert.equal(G.parse(G.serialize(s)), null);
});

test("hand over: leaving one mode while the other is on keeps DND and passes the original value on", () => {
    // focus first (DND was off), then game mode (sees DND on)
    const focus = G.focusEnter({ dnd: false }, {});
    const game = G.enter({ dnd: true, caffeine: false, profile: "balanced" }, { performance: true });
    // focus ends while game mode is on: DND stays on, game mode now owns "DND was off"
    const h = G.handOver(focus, game, { dnd: true });
    assert.deepEqual(h.restore, {});
    assert.equal(h.other.before.dnd, false);
    assert.equal(game.before.dnd, true, "input not changed");
    // then game mode ends: DND back off
    assert.equal(G.leave(h.other, { dnd: true, caffeine: true, profile: "performance" }).dnd, false);
    // no other mode: an ordinary leave
    assert.deepEqual(G.handOver(focus, null, { dnd: true }), { restore: { dnd: false }, other: null });
});
