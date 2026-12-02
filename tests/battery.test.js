const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/battery.js");

test("level: UPower's percentage as 0–1 whichever scale it comes in", () => {
    assert.equal(B.level(0.42), 0.42);
    assert.equal(B.level(42), 0.42);
    assert.equal(B.level(NaN), 0);
});

test("icon: the charge in seven steps, a bolt while charging", () => {
    assert.equal(B.icon(0.95, false), "battery_full");
    assert.equal(B.icon(0.03, false), "battery_alert");
    assert.equal(B.icon(0.5, false), "battery_4_bar");
    assert.equal(B.icon(0.5, true), "battery_charging_50");
});

test("warn: once when crossing 15 % and 5 % while discharging; never while charging (audit R3#4)", () => {
    assert.equal(B.warn(0.20, 0.15, false), "low");
    assert.equal(B.warn(0.15, 0.14, false), null);       // already past: no repeat
    assert.equal(B.warn(0.06, 0.05, false), "critical");
    assert.equal(B.warn(0.20, 0.10, false), "low");       // a jump still warns
    assert.equal(B.warn(0.20, 0.04, false), "critical");
    assert.equal(B.warn(0.20, 0.10, true), null);
    assert.equal(B.warn(-1, 0.10, false), null);           // the first reading is not a crossing
});

test("eta: minutes / hours, none when unknown", () => {
    assert.equal(B.eta(0), "");
    assert.equal(B.eta(45 * 60), "45 ph");
    assert.equal(B.eta(2 * 3600 + 5 * 60), "2 g 05 ph");
});
