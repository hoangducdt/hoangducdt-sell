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
    assert.deepEqual(H.EVENTS, ["startup", "wallpaper", "lock", "unlock", "power", "battery", "wifi", "sleep", "wake"]);
});

// 6.84: sleep / wake events, commands at idle thresholds
test("sleep and wake are events too", () => {
    assert.ok(H.EVENTS.includes("sleep") && H.EVENTS.includes("wake"));
    assert.deepEqual(H.plan({ sleep: "sync" }, "sleep", {}), { command: ["sh", "-c", "sync"], environment: { SELL_EVENT: "sleep" } });
});

test("idleList: whole minutes 1–600, a command at the threshold and / or on return, at most 8, sorted, one per minute", () => {
    assert.deepEqual(H.idleList([
        { minutes: 10, run: " a ", resume: "" },
        { minutes: "5", run: "", resume: "b" },
        { minutes: 0, run: "x" }, { minutes: 601, run: "x" }, { minutes: 3.5, run: "x" },
        { minutes: 7, run: "  ", resume: " " },
        { minutes: 10, run: "dup" }, null, "junk"
    ]), [{ minutes: 5, run: "", resume: "b" }, { minutes: 10, run: "a", resume: "" }]);
    assert.equal(H.idleList(Array.from({ length: 12 }, (_, i) => ({ minutes: i + 1, run: "x" }))).length, 8);
    assert.deepEqual(H.idleList(null), []);
});

test("idlePlan: SELL_EVENT idle / active with SELL_MINUTES; nothing for an empty side", () => {
    const e = { minutes: 15, run: "pause-music", resume: "" };
    assert.deepEqual(H.idlePlan(e, true), { command: ["sh", "-c", "pause-music"], environment: { SELL_EVENT: "idle", SELL_MINUTES: "15" } });
    assert.equal(H.idlePlan(e, false), null);
    assert.deepEqual(H.idlePlan({ minutes: 2, run: "", resume: "hi" }, false).environment, { SELL_EVENT: "active", SELL_MINUTES: "2" });
});
