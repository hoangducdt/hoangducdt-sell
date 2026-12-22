const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const N = require("../lib/netusage.js");

const at = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const T0 = at(2026, 12, 22);
const s = (boot, ...ifs) => ({ boot, ifs: Object.fromEntries(ifs.map(([i, name, rx, tx]) => [i, { name, rx, tx }])) });
const run = (...steps) => steps.reduce((st, [smp, now, skip]) => N.apply(st, smp, now, skip).state, N.empty());

test("parseSample: boot id, then index / name / counters; junk skipped, no boot id → null", () => {
    assert.deepEqual(N.parseSample("boot abc-1\n2 lan0 100 20\nx y\n3 wlan0 5 6\n"), s("abc-1", [2, "lan0", 100, 20], [3, "wlan0", 5, 6]));
    assert.equal(N.parseSample("2 lan0 1 2\n"), null);
    assert.equal(N.parseSample(""), null);
});

test("SAMPLE_SH: only interfaces with a device behind them (no lo, docker, bridges, VPN)", () => {
    const fs = require("node:fs");
    const smp = N.parseSample(execFileSync("sh", ["-c", N.SAMPLE_SH], { encoding: "utf8" }));
    assert.ok(smp && smp.boot);
    for (const i in smp.ifs) assert.ok(fs.existsSync("/sys/class/net/" + smp.ifs[i].name + "/device"));
});

test("apply: the first sample is only a baseline; then the difference goes to that day, per interface", () => {
    const st = run([s("b", [2, "lan0", 1000, 100]), T0], [s("b", [2, "lan0", 1500, 130]), T0 + 1], [s("b", [2, "lan0", 1600, 130], [3, "wlan0", 7, 3]), T0 + 2]);
    assert.deepEqual(st.days, { "2026-12-22": { lan0: [600, 30], wlan0: [7, 3] } });
});

test("apply: counter reset and reboot count from zero again, never negative", () => {
    assert.deepEqual(run([s("b", [2, "lan0", 1000, 100]), T0], [s("b", [2, "lan0", 40, 4]), T0 + 1]).days["2026-12-22"].lan0, [40, 4]);
    assert.deepEqual(run([s("b", [2, "lan0", 1000, 100]), T0], [s("c", [2, "lan0", 5000, 500]), T0 + 1]).days["2026-12-22"].lan0, [5000, 500]);
});

test("apply: a renamed interface is not counted twice (keyed by index)", () => {
    assert.deepEqual(run([s("b", [2, "eth0", 1000, 100]), T0], [s("b", [2, "lan0", 1010, 101]), T0 + 1]).days["2026-12-22"], { lan0: [10, 1] });
});

test("apply: an interface that vanished and came back goes on from where it was", () => {
    const st = run([s("b", [2, "lan0", 1000, 100], [3, "usb0", 50, 5]), T0], [s("b", [2, "lan0", 1000, 100]), T0 + 1], [s("b", [2, "lan0", 1000, 100], [3, "usb0", 60, 6]), T0 + 2]);
    assert.deepEqual(st.days["2026-12-22"], { usb0: [10, 1] });
});

test("apply: a skipped interface (hotspot) keeps its baseline moving", () => {
    const st = run([s("b", [3, "wlan0", 100, 100]), T0], [s("b", [3, "wlan0", 900, 900]), T0 + 1, ["wlan0"]], [s("b", [3, "wlan0", 910, 905]), T0 + 2]);
    assert.deepEqual(st.days["2026-12-22"], { wlan0: [10, 5] });
});

test("apply: day and month change; a clock that is not set yet is ignored", () => {
    const st = run([s("b", [2, "lan0", 0, 0]), at(2026, 12, 31, 23, 50)], [s("b", [2, "lan0", 10, 1]), at(2026, 12, 31, 23, 59)], [s("b", [2, "lan0", 30, 3]), at(2027, 1, 1, 0, 4)]);
    assert.deepEqual(st.days, { "2026-12-31": { lan0: [10, 1] }, "2027-01-01": { lan0: [20, 2] } });
    assert.deepEqual(N.totals(st.days, "2026-12"), { rx: 10, tx: 1 });
    assert.deepEqual(N.totals(st.days, "2027-01"), { rx: 20, tx: 2 });
    const r = N.apply(st, s("b", [2, "lan0", 99, 9]), 1000);
    assert.equal(r.state, st);
    assert.equal(r.added, 0);
});

test("prune: 13 months, this one included", () => {
    const days = { "2025-11-30": {}, "2025-12-01": {}, "2026-12-22": {} };
    assert.deepEqual(Object.keys(N.prune(days, T0)), ["2025-12-01", "2026-12-22"]);
});

test("parse: a broken file starts empty, broken rows are dropped, the rest survives a round trip", () => {
    assert.deepEqual(N.parse("nope"), N.empty());
    assert.deepEqual(N.parse('{"days":{"2026-12-22":{"lan0":[1,2],"x":[1,"a"],"y":[-1,2]},"bad":{"lan0":[1,2]}},"last":{"boot":5}}'), { days: { "2026-12-22": { lan0: [1, 2] } }, last: null, warned: null });
    const st = run([s("b", [2, "lan0", 0, 0]), T0], [s("b", [2, "lan0", 10, 1]), T0 + 1]);
    assert.deepEqual(N.parse(JSON.stringify(st)), st);
});

test("recent: the last n days, oldest first, empty days kept", () => {
    const r = N.recent({ "2026-12-22": { a: [1, 2], b: [3, 4] }, "2026-12-20": { a: [5, 0] } }, T0, 3);
    assert.deepEqual(r, [{ day: "2026-12-20", rx: 5, tx: 0 }, { day: "2026-12-21", rx: 0, tx: 0 }, { day: "2026-12-22", rx: 4, tx: 6 }]);
});

test("limitStep: 80 then 100, once a month each; straight past 100 is one notice; a new limit or month starts over", () => {
    const G = 1e9;
    let r = N.limitStep(null, "2026-12", 79 * G, 100); assert.deepEqual([r.level, r.warned], [0, null]);
    r = N.limitStep(r.warned, "2026-12", 81 * G, 100); assert.equal(r.level, 80);
    r = N.limitStep(r.warned, "2026-12", 90 * G, 100); assert.equal(r.level, 0);
    r = N.limitStep(r.warned, "2026-12", 100 * G, 100); assert.equal(r.level, 100);
    r = N.limitStep(r.warned, "2026-12", 300 * G, 100); assert.equal(r.level, 0);
    assert.equal(N.limitStep(null, "2026-12", 300 * G, 100).level, 100);
    assert.equal(N.limitStep(r.warned, "2026-12", 300 * G, 350).level, 80);
    assert.equal(N.limitStep(r.warned, "2027-01", 85 * G, 100).level, 80);
    assert.equal(N.limitStep(r.warned, "2026-12", 300 * G, 0).level, 0);
});

test("nextDelay: every 5 minutes, and one just before midnight so the old day gets its traffic", () => {
    assert.equal(N.nextDelay(T0), 300000);
    assert.equal(N.nextDelay(at(2026, 12, 22, 23, 58)), 119000);
    assert.equal(N.nextDelay(at(2026, 12, 23, 0, 0) - 1000), 2000);
    assert.equal(N.nextDelay(at(2026, 12, 23, 0, 0) - 10), 2000);
});

test("due: written after 15 minutes or 256 MB, never when nothing changed", () => {
    assert.equal(N.due(0, 1e9), false);
    assert.equal(N.due(1000, 60000), false);
    assert.equal(N.due(1000, 900000), true);
    assert.equal(N.due(300e6, 0), true);
});

test("human: decimal units, as providers bill", () => {
    assert.deepEqual([0, 999, 1500, 25e6, 1.25e9, 555.6e9, 2e12].map(N.human), ["0 B", "999 B", "1.5 kB", "25 MB", "1.3 GB", "556 GB", "2 TB"]);
});
