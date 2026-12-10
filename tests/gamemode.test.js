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

// ── auto game mode (5.55) ──
test("auto settings: off unless chosen; the app list keeps only non-empty patterns", () => {
    assert.deepEqual(G.autoSettings(undefined), { mode: "off", apps: G.DEFAULT_GAME_APPS });
    assert.deepEqual(G.autoSettings({ auto: "fullscreen" }).mode, "fullscreen");
    assert.equal(G.autoSettings({ auto: "bogus" }).mode, "off");
    assert.deepEqual(G.autoSettings({ auto: "apps", apps: [" gamescope ", "", 3, "steam_app_*"] }).apps, ["gamescope", "steam_app_*"]);
});

test("app patterns: * and ?, whole id, any case — nothing else is special", () => {
    assert.ok(G.matchApp("steam_app_570", ["steam_app_*"]));
    assert.ok(G.matchApp("Gamescope", ["gamescope"]));
    assert.ok(G.matchApp("game1", ["game?"]));
    assert.ok(!G.matchApp("my-gamescope", ["gamescope"]));
    assert.ok(!G.matchApp("a.b", ["a+b"]), "regex characters are literal");
    assert.ok(G.matchApp("a+b", ["a+b"]));
    assert.ok(!G.matchApp("", ["*"]));
    assert.ok(!G.matchApp("x", []));
});

test("auto wanted: fullscreen = the focused window covers its screen; apps = a matching window is open", () => {
    const fs = { mode: "fullscreen", apps: [] }, apps = { mode: "apps", apps: ["steam_app_*"] };
    assert.equal(G.autoWanted({ fullscreen: true, appIds: [] }, fs), true);
    assert.equal(G.autoWanted({ fullscreen: false, appIds: ["steam_app_1"] }, fs), false);
    assert.equal(G.autoWanted({ fullscreen: false, appIds: ["kitty", "steam_app_1"] }, apps), true);
    assert.equal(G.autoWanted({ fullscreen: true, appIds: ["mpv"] }, apps), false);
    assert.equal(G.autoWanted({ fullscreen: true, appIds: ["steam_app_1"] }, { mode: "off", apps: ["*"] }), false);
});

test("auto step: starts when wanted, stops only what it started, not again after the user turned it off", () => {
    assert.deepEqual(G.autoStep({ want: true, active: false, auto: false, suppressed: false }), { action: "start", suppressed: false });
    assert.deepEqual(G.autoStep({ want: true, active: true, auto: true, suppressed: false }), { action: null, suppressed: false });
    assert.deepEqual(G.autoStep({ want: false, active: true, auto: true, suppressed: false }), { action: "stop", suppressed: false });
    // turned on by hand: never turned off by the auto rule
    assert.deepEqual(G.autoStep({ want: false, active: true, auto: false, suppressed: false }), { action: null, suppressed: false });
    // the user turned it off while the game still runs: stays off until the game is gone
    assert.deepEqual(G.autoStep({ want: true, active: false, auto: false, suppressed: true }), { action: null, suppressed: true });
    assert.deepEqual(G.autoStep({ want: false, active: false, auto: false, suppressed: true }), { action: null, suppressed: false });
});

test("auto flag survives the state file; an old file without it is a hand-made one", () => {
    const e = G.enter(cur, { performance: true, auto: true });
    assert.equal(e.auto, true);
    assert.equal(G.parse(G.serialize(e)).auto, true);
    assert.equal(G.parse(G.serialize(G.enter(cur, { performance: true }))).auto, false);
});
