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
    assert.equal(B.warn(0.15, 0.14, false), null);
    assert.equal(B.warn(0.06, 0.05, false), "critical");
    assert.equal(B.warn(0.20, 0.10, false), "low");
    assert.equal(B.warn(0.20, 0.04, false), "critical");
    assert.equal(B.warn(0.20, 0.10, true), null);
    assert.equal(B.warn(-1, 0.10, false), null);
});

test("eta: minutes / hours, none when unknown", () => {
    assert.equal(B.eta(0), "");
    assert.equal(B.eta(45 * 60), "45 ph");
    assert.equal(B.eta(2 * 3600 + 5 * 60), "2 g 05 ph");
});

test("peripherals: mice, keyboards, headsets… with a level; the laptop battery, mains and level-less ones left out", () => {
    const B = require("../lib/battery.js");
    const list = B.peripherals([
        { key: "/m", kind: "Mouse", name: "MX Master", percentage: 0.45 },
        { key: "/h", kind: "Headset", name: "WH-1000", percentage: 80 },
        { key: "/b", kind: "Battery", name: "BAT0", percentage: 0.9 },
        { key: "/ac", kind: "LinePower", name: "AC", percentage: 0 },
        { key: "/k", kind: "Keyboard", name: "K380", percentage: 0 }
    ]);
    assert.deepEqual(list, [
        { key: "/m", name: "MX Master", icon: "mouse", level: 0.45 },
        { key: "/h", name: "WH-1000", icon: "headphones", level: 0.8 }
    ]);
});

test("peripheralWarn: once per device when it crosses 15 % / 5 %; the first reading never warns", () => {
    const B = require("../lib/battery.js");
    let r = B.peripheralWarn({}, [{ key: "/m", name: "Mouse", level: 0.12 }]);
    assert.deepEqual(r.warn, []);
    r = B.peripheralWarn(r.next, [{ key: "/m", name: "Mouse", level: 0.2 }]);
    r = B.peripheralWarn(r.next, [{ key: "/m", name: "Mouse", level: 0.14 }]);
    assert.deepEqual(r.warn, [{ name: "Mouse", level: 0.14, kind: "low" }]);
    r = B.peripheralWarn(r.next, [{ key: "/m", name: "Mouse", level: 0.13 }]);
    assert.deepEqual(r.warn, []);
    r = B.peripheralWarn(r.next, [{ key: "/m", name: "Mouse", level: 0.04 }]);
    assert.equal(r.warn[0].kind, "critical");
    r = B.peripheralWarn(r.next, []);
    assert.deepEqual(r.next, {});
});

test("charge limit: UPower path from the native path (unsafe → none), busctl argv, the reply read", () => {
    const B = require("../lib/battery.js");
    assert.equal(B.upowerPath("BAT0"), "/org/freedesktop/UPower/devices/battery_BAT0");
    assert.equal(B.upowerPath("../x"), "");
    assert.equal(B.upowerPath(""), "");
    assert.deepEqual(B.chargeSetArgv("/p", true).slice(-3), ["EnableChargeThreshold", "b", "true"]);
    assert.deepEqual(B.chargeReadArgv("/p").slice(0, 4), ["busctl", "--system", "--json=short", "get-property"]);
    assert.deepEqual(B.parseCharge('{"type":"b","data":true}\n{"type":"b","data":false}\n{"type":"u","data":75}\n{"type":"u","data":80}\n'),
        { supported: true, enabled: false, start: 75, end: 80 });
    assert.deepEqual(B.parseCharge('{"type":"b","data":true}\n{"type":"b","data":true}\n{"type":"u","data":4294967295}\n{"type":"u","data":80}\n'),
        { supported: true, enabled: true, start: null, end: 80 }, "G_MAXUINT = not set");
    assert.equal(B.parseCharge("Failed to get property"), null, "old UPower without the properties");
});

test("packs: health in percent from either scale, -1 when unknown; odd sysfs names left out", () => {
    const B = require("../lib/battery.js");
    assert.deepEqual(B.packs([{ name: "BAT0", healthSupported: true, health: 91.6 }, { name: "BAT1", healthSupported: false, health: 0 }, { name: "../x", healthSupported: true, health: 50 }]),
        [{ name: "BAT0", health: 92 }, { name: "BAT1", health: -1 }]);
    assert.equal(B.packs([{ name: "BAT0", healthSupported: true, health: 0.915 }])[0].health, 92);
    assert.deepEqual(B.packs(null), []);
});

test("cycles: only counts above 0; the line names the pack when there are several", () => {
    const B = require("../lib/battery.js");
    assert.deepEqual(B.parseCycles("BAT0\t318\nBAT1\t0\njunk\n"), { BAT0: 318 });
    assert.deepEqual(B.cyclesArgv(["BAT0", "a/b"]).slice(3), ["sh", "BAT0"]);
    const T = s => s;
    assert.equal(B.packLine({ name: "BAT0", health: 92 }, { BAT0: 318 }, false, T), "Sức khoẻ 92% · 318 chu kỳ sạc");
    assert.equal(B.packLine({ name: "BAT1", health: 80 }, {}, true, T), "BAT1: Sức khoẻ 80%");
    assert.equal(B.packLine({ name: "BAT1", health: -1 }, {}, true, T), "");
});
