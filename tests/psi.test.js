const test = require("node:test");
const assert = require("node:assert");
const P = require("../lib/psi.js");

const PSI = "some avg10=31.50 avg60=12.00 avg300=3.10 total=58469020\nfull avg10=4.20 avg60=1.00 avg300=0.17 total=56936540\n";

test("parse: some / full averages; junk or no PSI (old kernel, container) → null", () => {
    assert.deepStrictEqual(P.parse(PSI), { some: { avg10: 31.5, avg60: 12, avg300: 3.1 }, full: { avg10: 4.2, avg60: 1, avg300: 0.17 } });
    assert.strictEqual(P.parse(""), null);
    assert.strictEqual(P.parse("nonsense"), null);
});

const psi = (some10, some60, full10, full60) => P.parse(`some avg10=${some10} avg60=${some60} avg300=0 total=1\nfull avg10=${full10} avg60=${full60} avg300=0 total=1`);

test("level: some past warn → warn; full past crit → crit, once it has lasted (avg60) and still goes on (avg10)", () => {
    assert.strictEqual(P.level(psi(5, 5, 0, 0), 20, 10, true), "");
    assert.strictEqual(P.level(psi(25, 22, 3, 3), 20, 10, true), "warn");
    assert.strictEqual(P.level(psi(40, 30, 12, 11), 20, 10, true), "crit");
    assert.strictEqual(P.level(null, 20, 10, true), "");
});

test("level: a short burst, or one already over, is not told", () => {
    assert.strictEqual(P.level(psi(12, 2, 12, 2), 20, 10, true), "");
    assert.strictEqual(P.level(psi(60, 8, 50, 7), 20, 10, true), "");
    assert.strictEqual(P.level(psi(1, 40, 1, 30), 20, 10, true), "");
});

test("level: not short of RAM (a build stalling at its own cgroup limit) → not told", () => {
    assert.strictEqual(P.level(psi(60, 50, 50, 40), 20, 10, false), "");
});

test("shortOfRam: under 2 GiB available, or under 15 % on a small machine; unknown → short", () => {
    const G = 1024 ** 3, left = (total, free) => P.shortOfRam({ total: total * G, used: (total - free) * G });
    assert.strictEqual(left(32, 6.2), false);
    assert.strictEqual(left(32, 2.1), false);
    assert.strictEqual(left(32, 1.9), true);
    assert.strictEqual(left(64, 2.1), false);
    assert.strictEqual(left(8, 1.5), false);
    assert.strictEqual(left(8, 1), true);
    assert.strictEqual(P.shortOfRam({ total: 0, used: 0 }), true);
});

test("step: one notice per episode; again only after it eased (below half) and 10 minutes", () => {
    const M = 60000;
    let s = P.initial();
    let r = P.step(s, "warn", 25, 0); s = r.state;
    assert.strictEqual(r.notice, "warn");
    r = P.step(s, "warn", 30, 10000); s = r.state;
    assert.strictEqual(r.notice, "", "still the same episode");
    r = P.step(s, "crit", 60, 20000); s = r.state;
    assert.strictEqual(r.notice, "crit", "worse: told once more");
    r = P.step(s, "", 15, 30000); s = r.state;
    r = P.step(s, "warn", 25, 40000); s = r.state;
    assert.strictEqual(r.notice, "", "did not ease below half of warn (10)");
    r = P.step(s, "", 5, 50000); s = r.state;
    r = P.step(s, "warn", 25, 60000); s = r.state;
    assert.strictEqual(r.notice, "", "eased but within 10 minutes");
    r = P.step(s, "", 5, 11 * M); s = r.state;
    r = P.step(s, "warn", 25, 12 * M);
    assert.strictEqual(r.notice, "warn");
});

test("top: the biggest processes from ps (rss KiB, name), in MiB; junk lines dropped", () => {
    assert.deepStrictEqual(P.top(" 698140 Isolated Web Co\n667212 claude-desktop\nbad\n 532760 qs\n 10 tiny\n", 3),
        [{ name: "Isolated Web Co", mb: 682 }, { name: "claude-desktop", mb: 652 }, { name: "qs", mb: 520 }]);
});

test("thresholds: clamped to sane ranges, defaults for junk", () => {
    assert.deepStrictEqual(P.thresholds(0, 500), { warn: 5, crit: 100 });
    assert.deepStrictEqual(P.thresholds("x", undefined), { warn: 20, crit: 10 });
});

test("again: the same culprit is told once an hour, unless it gets worse; another one at once", () => {
    const last = { name: "a", lvl: "warn", at: 0 };
    assert.equal(P.again(null, "a", "warn", 0), true);
    assert.equal(P.again(last, "a", "warn", 1800000), false);
    assert.equal(P.again(last, "a", "crit", 1800000), true);
    assert.equal(P.again({ name: "a", lvl: "crit", at: 0 }, "a", "warn", 1800000), false);
    assert.equal(P.again(last, "b", "warn", 1000), true);
    assert.equal(P.again(last, "a", "warn", 3600000), true);
});
