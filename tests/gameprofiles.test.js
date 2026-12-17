// 6.147: per-game profiles (lib/gameprofiles.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/gameprofiles.js");

const PROFILES = {
    "steam_app_1245620": { gameHud: { enabled: true, style: "strip" }, crosshair: { enabled: false }, gameMode: true },
    "steam_app_*": { crosshair: { enabled: true } },
    "gamescope": { rgb: { mode: "Static", colors: ["FF0000"] } },
};

test("pick: the focused window's profile first, else the first open window that has one; exact before glob", () => {
    const wins = [{ app_id: "firefox", is_focused: false }, { app_id: "gamescope", is_focused: false }, { app_id: "steam_app_1245620", is_focused: true }];
    assert.equal(P.pick(wins, PROFILES).key, "steam_app_1245620");
    wins[2].is_focused = false; wins[0].is_focused = true;
    assert.equal(P.pick(wins, PROFILES).key, "gamescope");          // the first open one with a profile
    assert.equal(P.pick([{ app_id: "steam_app_42", is_focused: true }], PROFILES).key, "steam_app_*");
    assert.equal(P.pick([{ app_id: "kitty", is_focused: true }], PROFILES), null);
    assert.equal(P.pick([], PROFILES), null);
    assert.equal(P.pick(null, null), null);
});

test("clean: only known keys and values; a bad part dropped, not the profile", () => {
    assert.deepEqual(P.clean({ gameHud: { enabled: "yes", style: "strip", rm: 1 }, crosshair: { enabled: true, code: "0;P;c;1" }, gameMode: 1, junk: 2 }),
        { gameHud: { style: "strip" }, crosshair: { enabled: true, code: "0;P;c;1" } });
    assert.deepEqual(P.clean({ gameHud: { style: "big" } }), {});
    assert.deepEqual(P.clean({ crosshair: { code: "x".repeat(300) } }), {});
    assert.deepEqual(P.clean({ rgb: { mode: "Breathing", colors: ["00FF00"], brightness: 50, speed: 20 } }).rgb.mode, "Breathing");
    assert.deepEqual(P.clean({ rgb: { colors: [] } }), {});           // no mode → no rgb part
    assert.deepEqual(P.clean(null), {});
    assert.deepEqual(P.clean("x"), {});
    assert.equal(P.clean({ gameMode: true }).gameMode, true);
});

test("over: a profile's part laid over the config section (the config itself untouched)", () => {
    const base = { enabled: false, style: "panel", corner: "top-left" };
    const out = P.over(base, { style: "strip" });
    assert.deepEqual(out, { enabled: false, style: "strip", corner: "top-left" });
    assert.equal(base.style, "panel");
    assert.equal(P.over(base, undefined), base);
});

test("keyOf: a window's profile key — its app id (games through Steam: steam_app_N)", () => {
    assert.equal(P.keyOf({ app_id: "steam_app_814380" }), "steam_app_814380");
    assert.equal(P.keyOf({ app_id: "" }), "");
    assert.equal(P.keyOf(null), "");
});
