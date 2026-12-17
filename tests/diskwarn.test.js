const { test } = require("node:test");
const assert = require("node:assert");
const D = require("../lib/diskwarn.js");

// 6.37: low disk space — the watched paths read with one df, a warning once per crossing.
const DF = ["File                  1B-blocks         Used    Avail",
    "/              100000000000  95000000000  5000000000",
    "/home          100000000000  95000000000  5000000000",    // the same filesystem as "/": once
    "/mnt/my data   200000000000 100000000000 100000000000",
    "/gone"].join("\n");

test("parseDf: per path, same filesystem once, path with spaces", () => {
    const d = D.parseDf(DF);
    assert.deepStrictEqual(Object.keys(d), ["/", "/mnt/my data"]);
    assert.strictEqual(d["/"].usage, 0.95);
    assert.strictEqual(d["/"].avail, 5e9);
    assert.deepStrictEqual(D.parseDf(""), {});
});

test("level: ok / warn / crit, thresholds kept in range", () => {
    assert.strictEqual(D.level(0.5, 90, 97), "ok");
    assert.strictEqual(D.level(0.9, 90, 97), "warn");
    assert.strictEqual(D.level(0.98, 90, 97), "crit");
    assert.strictEqual(D.level(0.95, 99, 50), "ok");     // crit below warn → raised to warn
    assert.strictEqual(D.level(0.995, 99, 50), "crit");
    assert.strictEqual(D.level(0.4, 10, 97), "ok");      // warn kept ≥ 50 %
    assert.strictEqual(D.level(0.6, 10, 97), "warn");
});

test("crossings: warns once per rise, re-arms only after falling 2 points below", () => {
    let r = D.crossings({}, D.parseDf(DF), 90, 97);
    assert.deepStrictEqual(r.notices.map(n => [n.path, n.level]), [["/", "warn"]]);
    r = D.crossings(r.levels, D.parseDf(DF), 90, 97);
    assert.deepStrictEqual(r.notices, []);                 // still full: no repeat
    const fuller = { "/": { usage: 0.98, avail: 2e9, total: 1e11 } };
    r = D.crossings(r.levels, fuller, 90, 97);
    assert.deepStrictEqual(r.notices.map(n => n.level), ["crit"]);
    r = D.crossings(r.levels, { "/": { usage: 0.89, avail: 1.1e10, total: 1e11 } }, 90, 97);
    assert.strictEqual(r.levels["/"], "warn");             // 89 %: inside the 2-point margin, not re-armed
    r = D.crossings(r.levels, { "/": { usage: 0.87, avail: 1.3e10, total: 1e11 } }, 90, 97);
    assert.strictEqual(r.levels["/"], "ok");
    r = D.crossings(r.levels, { "/": { usage: 0.91, avail: 9e9, total: 1e11 } }, 90, 97);
    assert.deepStrictEqual(r.notices.map(n => n.level), ["warn"]);
});

test("paths: / first, the user's absolute paths, no duplicates or odd entries", () => {
    assert.deepStrictEqual(D.paths(["/home", "/", "relative", "", null, "/home", "/a\nb"]), ["/", "/home"]);
    assert.deepStrictEqual(D.paths(null), ["/"]);
});

test("gb: free space as text", () => {
    assert.strictEqual(D.gb(5e9), "5.0 GB");
    assert.strictEqual(D.gb(123.4e9), "123 GB");
    assert.strictEqual(D.gb(5e8), "0.5 GB");
});
