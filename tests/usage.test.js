const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../lib/usage.js");
const L = (y, mo, d, h = 0, mi = 0, s = 0, ms = 0) => new Date(y, mo - 1, d, h, mi, s, ms).getTime();

test("usage: a span split at local midnight, whole seconds, nothing for empty / backwards spans", () => {
    assert.deepEqual(U.split(L(2026, 12, 3, 23, 59, 0), L(2026, 12, 4, 0, 1, 30)), [["2026-12-03", 60], ["2026-12-04", 90]]);
    assert.deepEqual(U.split(L(2026, 12, 3, 10), L(2026, 12, 3, 10, 0, 0, 400)), []);
    assert.deepEqual(U.split(L(2026, 12, 3, 10), L(2026, 12, 3, 9)), []);
});

test("usage: add a span to an app; app ids only (empty / odd ids dropped, long ones cut)", () => {
    let d = {};
    d = U.add(d, "org.mozilla.firefox", L(2026, 12, 3, 10), L(2026, 12, 3, 10, 30));
    d = U.add(d, "org.mozilla.firefox", L(2026, 12, 3, 11), L(2026, 12, 3, 11, 0, 15));
    d = U.add(d, "kitty", L(2026, 12, 3, 23, 50), L(2026, 12, 4, 0, 10));
    d = U.add(d, "", L(2026, 12, 3, 9), L(2026, 12, 3, 10));
    d = U.add(d, "bad\nid", L(2026, 12, 3, 9), L(2026, 12, 3, 10));
    assert.deepEqual(d, { "2026-12-03": { "org.mozilla.firefox": 1815, kitty: 600 }, "2026-12-04": { kitty: 600 } });
    assert.equal(Object.keys(U.add({}, "x".repeat(300), L(2026, 1, 1), L(2026, 1, 1, 1))["2026-01-01"])[0].length, 128);
});

test("usage: a span longer than the cap counts only the cap (a missed idle / suspend)", () => {
    const d = U.add({}, "kitty", L(2026, 12, 3, 8), L(2026, 12, 3, 20), 3600);
    assert.deepEqual(d, { "2026-12-03": { kitty: 3600 } });
});

test("usage: keep only the last N days; parse junk safely", () => {
    const d = { "2026-11-01": { a: 1 }, "2026-11-04": { a: 2 }, "2026-12-03": { b: 3 }, "junk": { c: 1 } };
    assert.deepEqual(Object.keys(U.prune(d, L(2026, 12, 3, 15), 30)).sort(), ["2026-11-04", "2026-12-03"]);
    assert.deepEqual(U.parse("not json"), {});
    assert.deepEqual(U.parse('{"2026-12-03":{"a":5,"b":"x","c":-1},"x":1}'), { "2026-12-03": { a: 5 } });
});

test("usage: top apps over the last N days, with a share of the total", () => {
    const d = { "2026-12-01": { a: 100, b: 50 }, "2026-12-02": { b: 200 }, "2026-12-03": { a: 30, c: 20 } };
    assert.deepEqual(U.top(d, L(2026, 12, 3, 12), 1, 5), [{ app: "a", secs: 30, share: 0.6 }, { app: "c", secs: 20, share: 0.4 }]);
    assert.deepEqual(U.top(d, L(2026, 12, 3, 12), 7, 2).map(x => [x.app, x.secs]), [["b", 250], ["a", 130]]);
    assert.deepEqual(U.top({}, L(2026, 12, 3), 7, 5), []);
});

test("usage: hours / minutes for display; write argv keeps the file 0600 and the path an argument", () => {
    assert.deepEqual(U.hm(3725), { h: 1, m: 2 });
    assert.deepEqual(U.hm(59), { h: 0, m: 0 });
    const a = U.writeArgv("/s/usage.json");
    assert.equal(a[0], "sh");
    assert.match(a[2], /umask 077/);
    assert.match(a[2], /t="\$1\.tmp\.\$\$"; cat > "\$t" && mv -f "\$t" "\$1"/);
    assert.deepEqual(a.slice(3), ["sh", "/s/usage.json"]);
    assert.deepEqual(require("../lib/defaults.js").DEFAULTS.usage, { enabled: false, keepDays: 30 });
});
