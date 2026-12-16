// 6.56: shell event hooks — the user's own command per event, run through sh with SELL_* variables.
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/hooks.js");

test("plan: sh -c the user's command, SELL_EVENT + the event's variables", () => {
    const p = H.plan({ wallpaper: "notify-send hi" }, "wallpaper", { path: "/w/a.png" });
    assert.deepEqual(p.command, ["sh", "-c", "notify-send hi"]);
    assert.deepEqual(p.environment, { SELL_EVENT: "wallpaper", SELL_PATH: "/w/a.png" });
});

test("plan: no command / blank / unknown event / not a string → nothing", () => {
    assert.equal(H.plan({}, "lock", {}), null);
    assert.equal(H.plan({ lock: "   " }, "lock", {}), null);
    assert.equal(H.plan({ nope: "x" }, "nope", {}), null);
    assert.equal(H.plan({ lock: 5 }, "lock", {}), null);
    assert.equal(H.plan(null, "lock", {}), null);
});

test("plan: variable names made safe, values as text, null → empty", () => {
    const p = H.plan({ battery: "x" }, "battery", { "level-pct": 14, state: null, "a b": true });
    assert.deepEqual(p.environment, { SELL_EVENT: "battery", SELL_LEVEL_PCT: "14", SELL_STATE: "", SELL_A_B: "true" });
});

test("EVENTS lists every event the shell sends", () => {
    assert.deepEqual(H.EVENTS, ["startup", "wallpaper", "lock", "unlock", "power", "battery", "wifi"]);
});
