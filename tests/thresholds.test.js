// 6.44: warning / critical thresholds for the bar's resource chips (bar.sysmon.thresholds):
// per item { warn, crit } in percent (temperatures in °C); past one → the chip is tinted.
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/thresholds.js");

test("settings: defaults per item, odd values back to them, crit never below warn", () => {
    const s = T.settings({ cpu: { warn: 70, crit: 90 }, ram: { warn: "x", crit: 200 }, swap: { warn: 90, crit: 40 } });
    assert.deepEqual(s.cpu, { warn: 70, crit: 90 });
    assert.deepEqual(s.ram, { warn: T.DEFAULTS.ram.warn, crit: T.DEFAULTS.ram.crit });
    assert.deepEqual(s.swap, { warn: 90, crit: 90 });
    assert.deepEqual(T.settings(null).temp, T.DEFAULTS.temp);
});

test("level: value 0..1 (temperatures as °C / 100) against the item's thresholds; off / unknown / no value → ok", () => {
    const s = T.settings({});
    assert.equal(T.level("cpu", 0.5, s), "ok");
    assert.equal(T.level("cpu", s.cpu.warn / 100, s), "warn");
    assert.equal(T.level("cpu", 0.99, s), "crit");
    assert.equal(T.level("temp", 0.95, s), "crit");
    assert.equal(T.level("net", 1, s), "ok");
    assert.equal(T.level("cpu", null, s), "ok");
    assert.equal(T.level("cpu", 0.99, T.settings({ cpu: { warn: 0, crit: 0 } })), "ok", "0 = off");
});
