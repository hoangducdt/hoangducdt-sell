const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/gamemode.js");
const N = require("../lib/niriconf.js");

const cur = { dnd: false, caffeine: false, profile: "balanced" };

test("enter: remembers what was there, turns on DND + caffeine + performance (when the machine has it)", () => {
    const e = G.enter(cur, { performance: true });
    assert.deepEqual(e.before, cur);
    assert.deepEqual(e.applied, { dnd: true, caffeine: true, profile: "performance" });
    // no power-profiles daemon / no performance profile: the profile is left alone
    assert.equal(G.enter(cur, { performance: false }).applied.profile, "balanced");
    assert.equal(G.enter({ dnd: false, caffeine: false, profile: "" }, { performance: false }).applied.profile, "");
});

test("leave: puts back what game mode changed; what the user changed meanwhile stays theirs", () => {
    const e = G.enter(cur, { performance: true });
    assert.deepEqual(G.leave(e, e.applied), { dnd: false, caffeine: false, profile: "balanced" });
    // the user switched to power-saver and turned DND off by hand during the game
    assert.deepEqual(G.leave(e, { dnd: false, caffeine: true, profile: "power-saver" }), { caffeine: false });
    // DND was already on before: nothing to undo there
    const e2 = G.enter({ dnd: true, caffeine: false, profile: "balanced" }, { performance: true });
    assert.deepEqual(G.leave(e2, e2.applied), { dnd: true, caffeine: false, profile: "balanced" });
});

test("state file: round trip; junk or a half-written file means 'not in game mode'", () => {
    const e = G.enter(cur, { performance: true });
    assert.deepEqual(G.parse(G.serialize(e)), e);
    assert.equal(G.parse(""), null);
    assert.equal(G.parse("{"), null);
    assert.equal(G.parse('{"before":{}}'), null);
    assert.equal(G.parse('{"before":{"dnd":"yes","caffeine":false,"profile":"x"},"applied":{"dnd":true,"caffeine":true,"profile":"performance"}}'), null);
});

test("niri: animations off only in the shell's own fragment; turning it back gives the same bytes", () => {
    const base = N.layoutKdl({ hotCornersOff: true });
    const game = N.layoutKdl({ hotCornersOff: true, animationsOff: true });
    assert.ok(!/animations/.test(base));
    assert.match(game, /\nanimations \{\n {4}off\n\}\n/);
    assert.equal(N.layoutKdl({ hotCornersOff: true, animationsOff: false }), base);
});
