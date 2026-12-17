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
    assert.deepEqual(require("../lib/defaults.js").DEFAULTS.usage, { enabled: false, keepDays: 30, limits: {} });
});

// 6.70: per-day limits — { app_id: minutes }; junk dropped, minutes whole and in 1..1440.
test("usage limits: cleanLimits keeps sane app ids and minutes only", () => {
    assert.deepEqual(U.cleanLimits({ firefox: 60, steam: 90.7, "": 5, bad: 0, neg: -3, huge: 5000, str: "30", nan: NaN, "a\nb": 10 }),
        { firefox: 60, steam: 90, huge: 1440 });
    assert.deepEqual(U.cleanLimits(null), {});
    assert.deepEqual(U.cleanLimits([1, 2]), {});
});

test("usage limits: usedToday adds the running span of the focused app to today's total", () => {
    const now = new Date(2026, 11, 16, 15, 0, 0).getTime();
    const day = U.dayKey(now);
    const data = { [day]: { firefox: 600, kitty: 100 }, "2026-12-15": { firefox: 9999 } };
    assert.equal(U.usedToday(data, now, "firefox"), 600);
    assert.equal(U.usedToday(data, now, "firefox", { app: "firefox", since: now - 120000 }), 720);
    assert.equal(U.usedToday(data, now, "firefox", { app: "kitty", since: now - 120000 }), 600);
    // a span begun yesterday only counts from midnight
    assert.equal(U.usedToday({}, now, "x", { app: "x", since: now - 16 * 3600000 }), 15 * 3600);
    assert.equal(U.usedToday({}, now, ""), 0);
});

test("usage limits: limitCheck — none without a limit or when skipped today; warn in the last 5 minutes; over once spent (+ extra minutes)", () => {
    const lim = { firefox: 60 };
    assert.deepEqual(U.limitCheck(lim, "kitty", 99999, {}), { state: "none", left: 0, limit: 0 });
    assert.deepEqual(U.limitCheck(lim, "firefox", 30 * 60, {}), { state: "ok", left: 30 * 60, limit: 60 });
    assert.deepEqual(U.limitCheck(lim, "firefox", 56 * 60, {}), { state: "warn", left: 4 * 60, limit: 60 });
    assert.deepEqual(U.limitCheck(lim, "firefox", 60 * 60, {}), { state: "over", left: 0, limit: 60 });
    assert.deepEqual(U.limitCheck(lim, "firefox", 61 * 60, { extra: { firefox: 5 } }), { state: "warn", left: 4 * 60, limit: 60 });
    assert.equal(U.limitCheck(lim, "firefox", 99 * 60, { skipped: { firefox: true } }).state, "none");
    assert.equal(U.limitCheck(lim, "", 99 * 60, {}).state, "none");
});

// 6.70: the cover takes the keyboard, and niri then reports no focused window (app ""): the block must
// hold through that, or the cover vanished the moment it appeared (nested niri, 2026-12-16).
test("usage limits: holdStep keeps the block while nothing is focused; another app lets go", () => {
    let h = U.holdStep("", { app: "firefox", over: true });
    assert.equal(h, "firefox");
    h = U.holdStep(h, { app: "", over: false });       // the cover has the keyboard
    assert.equal(h, "firefox");
    assert.equal(U.holdStep(h, { app: "kitty", over: false }), "");
    assert.equal(U.holdStep(h, { app: "steam", over: true }), "steam");
    assert.equal(U.holdStep(h, { app: "firefox", over: false }), "");   // +5 min / not today
    assert.equal(U.holdStep("", { app: "kitty", over: false }), "");
});

test("usage limits: the cover closes the blocked window by id and shows the app's own limit", () => {
    const fs = require("node:fs");
    const ov = fs.readFileSync(__dirname + "/../modules/breaks/LimitOverlay.qml", "utf8");
    const sv = fs.readFileSync(__dirname + "/../services/Usage.qml", "utf8");
    const shell = fs.readFileSync(__dirname + "/../shell.qml", "utf8");
    assert.match(ov, /Usage\.closeBlocked\(\)/);
    assert.match(ov, /Usage\.limits\[app\]/);            // not Usage.limit: that is the focused app's (none under the cover)
    assert.match(sv, /Niri\.action\("close-window", "--id", String\(blockedWindow\)\)/);
    assert.match(sv, /U\.holdStep\(/);
    assert.match(shell, /LimitOverlay \{\}/);
});

// 6.70.1: Settings' limit editor
test("usage limits: setLimit adds / changes / removes one app's limit, cleaning the rest", () => {
    assert.deepEqual(U.setLimit({}, "firefox", 60), { firefox: 60 });
    assert.deepEqual(U.setLimit({ firefox: 60, junk: "x" }, "firefox", 45), { firefox: 45 });
    assert.deepEqual(U.setLimit({ firefox: 60, kitty: 30 }, "firefox", 0), { kitty: 30 });
    assert.deepEqual(U.setLimit({ firefox: 60 }, "", 30), { firefox: 60 });
    assert.deepEqual(U.setLimit(null, "steam", 9999), { steam: 1440 });
});

test("usage limits: stepMinutes — 5-minute steps under 30, 15 above; never under 5 or over 24 h", () => {
    assert.equal(U.stepMinutes(60, 1), 75);
    assert.equal(U.stepMinutes(60, -1), 45);
    assert.equal(U.stepMinutes(30, -1), 25);
    assert.equal(U.stepMinutes(25, 1), 30);
    assert.equal(U.stepMinutes(30, 1), 45);
    assert.equal(U.stepMinutes(5, -1), 5);
    assert.equal(U.stepMinutes(1440, 1), 1440);
    assert.equal(U.stepMinutes(7, -1), 5);
});
