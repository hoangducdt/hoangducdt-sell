// 6.16: who is keeping the machine from sleeping / the screen from turning off (logind inhibitors)
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../lib/inhibitors.js");

const OUT = "uid=1000\n" + JSON.stringify({ type: "a(ssssuu)", data: [[
    ["sleep", "hoangducdt", "lock first", "delay", 1000, 10],
    ["handle-power-key:handle-suspend-key", "niri", "niri handles keys", "block", 1000, 20],
    ["sleep:idle", "Firefox", "Playing video", "block", 1000, 30],
    ["shutdown", "packagekitd", "Installing updates", "block", 0, 40],
    ["idle", "steam", "", "block", 1000, 50]
]] }) + "\n";

test("parse: only blocking sleep / idle / shutdown inhibitors (key handling and delays are not)", () => {
    const r = I.parse(OUT);
    assert.deepEqual(r.map(x => x.who), ["Firefox", "packagekitd", "steam"]);
    assert.deepEqual(r[0], { what: ["sleep", "idle"], who: "Firefox", why: "Playing video", pid: 30, mine: true });
    assert.equal(r[1].mine, false);   // root's: never offered to end
    assert.deepEqual(I.parse(""), []);
    assert.deepEqual(I.parse("uid=1000\nnot json"), []);
});

test("endArgv: SIGTERM to that pid only for the user's own processes", () => {
    const r = I.parse(OUT);
    assert.deepEqual(I.endArgv(r[0]), ["kill", "-TERM", "30"]);
    assert.equal(I.endArgv(r[1]), null);
    assert.equal(I.endArgv({ mine: true, pid: 0 }), null);
});
