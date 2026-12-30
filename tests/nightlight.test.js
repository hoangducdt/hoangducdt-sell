const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const N = require("../lib/nightlight.js");
const night = require("../lib/defaults.js").DEFAULTS?.nightLight ?? { mode: "schedule", temperature: 4000, sunset: "19:00", sunrise: "06:30" };

test("order: one line with the names the program reads", () => {
    const o = JSON.parse(N.order(night));
    assert.deepEqual(o, { temp: 4000, always: false, sunset: "19:00", sunrise: "06:30" });
    assert.equal(JSON.parse(N.order({ ...night, mode: "always" })).always, true);
    assert.ok(!N.order({ ...night, sunset: "1\n2" }).includes("\n"));
    const go = fs.readFileSync(path.join(__dirname, "../night/internal/plan/plan.go"), "utf8");
    for (const k of Object.keys(o)) assert.ok(go.includes('`json:"' + k + '"`'), k);
});

test("parse: what the program says about the screens, nothing else", () => {
    assert.deepEqual(N.parse('{"lit":2,"refused":1,"temp":4000}'), { lit: 2, refused: 1, temp: 4000 });
    for (const s of ["", "x", "null", "[]", "{}", '{"lit":"2","refused":0}']) assert.equal(N.parse(s), null, s);
    assert.equal(N.blocked(N.parse('{"lit":0,"refused":1}')), true);
    assert.equal(N.blocked({ lit: 1, refused: 0 }), false);
    assert.equal(N.blocked(null), false);
});
