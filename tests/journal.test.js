const test = require("node:test");
const assert = require("node:assert/strict");
const J = require("../lib/journal.js");

test("argv: system journal, a level and worse, this boot, newest N as JSON", () => {
    const a = J.argv({ scope: "system", prio: 4, range: "boot", limit: 200 });
    assert.equal(a[0], "journalctl");
    assert.ok(a.includes("--no-pager"));
    assert.deepEqual(a.slice(a.indexOf("-o"), a.indexOf("-o") + 2), ["-o", "json"]);
    assert.ok(a.some(x => x.startsWith("--output-fields=") && x.includes("MESSAGE") && x.includes("PRIORITY")));
    assert.deepEqual(a.slice(a.indexOf("-n"), a.indexOf("-n") + 2), ["-n", "200"]);
    assert.deepEqual(a.slice(a.indexOf("-p"), a.indexOf("-p") + 2), ["-p", "0..4"]);
    assert.ok(a.includes("-b"));
    assert.ok(!a.includes("--user"));
});

test("argv: user scope, ranges, a unit or an identifier, a text search", () => {
    assert.ok(J.argv({ scope: "user" }).includes("--user"));
    const h = J.argv({ range: "1h" });
    assert.deepEqual(h.slice(h.indexOf("--since"), h.indexOf("--since") + 2), ["--since", "-1h"]);
    const d = J.argv({ range: "today" });
    assert.deepEqual(d.slice(d.indexOf("--since"), d.indexOf("--since") + 2), ["--since", "today"]);
    const p = J.argv({ range: "prev" });
    assert.deepEqual(p.slice(p.indexOf("-b"), p.indexOf("-b") + 2), ["-b", "-1"]);
    const u = J.argv({ source: "NetworkManager.service" });
    assert.deepEqual(u.slice(u.indexOf("-u"), u.indexOf("-u") + 2), ["-u", "NetworkManager.service"]);
    const t = J.argv({ source: "sddm" });
    assert.deepEqual(t.slice(t.indexOf("-t"), t.indexOf("-t") + 2), ["-t", "sddm"]);
    const g = J.argv({ text: "fail" });
    assert.deepEqual(g.slice(g.indexOf("-g"), g.indexOf("-g") + 2), ["-g", "fail"]);
    assert.ok(g.includes("--case-sensitive=false"));
});

test("argv: odd values fall back to safe defaults, an option-looking filter is dropped", () => {
    const a = J.argv({ prio: 99, range: "x", limit: 1e9, source: "-f", text: "--follow" });
    assert.deepEqual(a.slice(a.indexOf("-p"), a.indexOf("-p") + 2), ["-p", "0..3"]);
    assert.ok(a.includes("-b"));
    assert.ok(Number(a[a.indexOf("-n") + 1]) <= J.MAX);
    assert.ok(!a.includes("-u") && !a.includes("-t") && !a.includes("-g") && !a.includes("-f"));
    assert.ok(!J.argv({ source: "a b\nc" }).includes("-t"));
    assert.ok(J.argv({}).length > 0);
});

test("followArgv: the same filter, live, readable (no JSON, no line cap)", () => {
    const f = J.followArgv({ scope: "user", prio: 3, source: "sddm" });
    assert.equal(f[0], "journalctl");
    assert.ok(f.includes("-f") && f.includes("--user"));
    assert.ok(!f.includes("json"));
    assert.deepEqual(f.slice(f.indexOf("-t"), f.indexOf("-t") + 2), ["-t", "sddm"]);
});

const line = o => JSON.stringify(o);
test("parse: JSON lines → newest first, source, level, first line", () => {
    const text = [
        line({ __REALTIME_TIMESTAMP: "1700000000000000", PRIORITY: "3", SYSLOG_IDENTIFIER: "kdeconnectd", _SYSTEMD_UNIT: "user@1000.service", MESSAGE: "bad\nmore" }),
        "not json",
        "",
        line({ __REALTIME_TIMESTAMP: "1700000001000000", PRIORITY: "4", _SYSTEMD_UNIT: "foo.service", MESSAGE: "warn" }),
        line({ __REALTIME_TIMESTAMP: "1700000002000000", PRIORITY: "6", _COMM: "bar", MESSAGE: [104, 195, 160] }),
        line({ __REALTIME_TIMESTAMP: "1700000003000000", PRIORITY: "6", MESSAGE: null })
    ].join("\n");
    const e = J.parse(text);
    assert.equal(e.length, 4);
    assert.deepEqual(e.map(x => x.time), [1700000003000, 1700000002000, 1700000001000, 1700000000000]);
    assert.equal(e[3].source, "kdeconnectd");
    assert.equal(e[3].prio, 3);
    assert.equal(e[3].first, "bad");
    assert.equal(e[3].message, "bad\nmore");
    assert.equal(e[2].source, "foo.service");
    assert.equal(e[1].message, "hà");          // bytes: UTF-8 decoded
    assert.equal(e[1].source, "bar");
    assert.equal(e[0].message, "");
    assert.equal(J.parse("").length, 0);
    assert.equal(J.parse(undefined).length, 0);
});

test("level: err / warn / info buckets; label for each level", () => {
    assert.equal(J.level(0), "err");
    assert.equal(J.level(3), "err");
    assert.equal(J.level(4), "warn");
    assert.equal(J.level(5), "info");
    assert.equal(J.level(7), "info");
    for (const l of J.LEVELS) assert.ok(l.label && Number.isInteger(l.prio));
});

test("sources: the most frequent first, capped", () => {
    const e = ["a", "b", "a", "c", "a", "b", ""].map(source => ({ source }));
    assert.deepEqual(J.sources(e, 2), [{ source: "a", count: 3 }, { source: "b", count: 2 }]);
    assert.deepEqual(J.sources([], 5), []);
});
