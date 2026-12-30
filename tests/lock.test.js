const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lock.js");

test("failDelay: free tries, then a growing wait (capped)", () => {
    assert.equal(L.failDelay(0), 0);
    assert.equal(L.failDelay(2), 0);
    assert.equal(L.failDelay(3), 5);
    assert.equal(L.failDelay(4), 10);
    assert.equal(L.failDelay(50), 60);
});

test("videoPlay: nothing while hidden or 0×0, the scaled copy on screen, the clip in Settings", () => {
    const L = require("../lib/lock.js");
    const on = { kind: "video", interactive: true, shown: true, settingsOpen: false, w: 1920, h: 1080 };
    assert.equal(L.videoPlay(on), "scaled");
    assert.equal(L.videoPlay({ ...on, shown: false }), "");
    assert.equal(L.videoPlay({ ...on, w: 0, h: 0 }), "");
    assert.equal(L.videoPlay({ ...on, kind: "image" }), "");
    assert.equal(L.videoPlay({ ...on, interactive: false }), "");
    assert.equal(L.videoPlay({ ...on, interactive: false, settingsOpen: true }), "clip");
    assert.equal(L.videoPlay({ ...on, interactive: false, settingsOpen: true, shown: false }), "");
});

test("lock preview: the hidden preview window's surface is told it is not shown", () => {
    const fs = require("node:fs");
    const lock = fs.readFileSync(__dirname + "/../modules/lock/Lock.qml", "utf8");
    const surf = fs.readFileSync(__dirname + "/../modules/lock/LockSurface.qml", "utf8");
    assert.match(lock, /id: previewSurf[\s\S]{0,200}shown: root\.previewing/);
    assert.match(surf, /LK\.videoPlay\(/);
});

test("lock screen's enrolled check (lib/fprint.js parseList): only `fprintd-list` lines naming an enrolled finger count", () => {
    const F = require("../lib/fprint.js"), has = t => F.parseList(t).fingers.length > 0;
    assert.equal(has("Using device /net/reactivated/Fprint/Device/0\nFingerprints for user u on Goodix (press):\n - #0: right-index-finger\n"), true);
    assert.equal(has("Using device /net/reactivated/Fprint/Device/0\nUser u has no fingers enrolled for Goodix.\n"), false);
    assert.equal(has("No devices available\n"), false);
    assert.equal(has("sh: 1: exec: fprintd-list: not found\n"), false);
    assert.equal(has(""), false);
});

test("fprintStep: scans on lock and wake, stops after a miss, retries on ask up to the cap (a wake keeps the count)", () => {
    const on = { enabled: true, enrolled: true };
    let s = L.fprintStep(L.FP0, "lock", on);
    assert.deepEqual(s, { run: true, misses: 0, note: "" });
    assert.equal(L.fprintStep(L.FP0, "lock", { enabled: false, enrolled: true }).run, false);
    assert.equal(L.fprintStep(L.FP0, "lock", { enabled: true, enrolled: false }).run, false);
    s = L.fprintStep(s, "nomatch", on);
    assert.deepEqual(s, { run: false, misses: 1, note: "nomatch" });
    s = L.fprintStep(s, "retry", on);
    assert.equal(s.run, true);
    s = L.fprintStep(s, "error", on);
    assert.deepEqual(s, { run: false, misses: 1, note: "idle" });
    for (let i = 0; i < L.FP_MAX; i++) s = L.fprintStep(L.fprintStep(s, "retry", on), "nomatch", on);
    assert.equal(s.misses >= L.FP_MAX, true);
    s = L.fprintStep(s, "retry", on);
    assert.deepEqual(s, { run: false, misses: s.misses, note: "limit" });
    s = L.fprintStep(s, "wake", on);
    assert.deepEqual(s, { run: false, misses: s.misses, note: "limit" });
    s = L.fprintStep(s, "lock", on);
    assert.deepEqual(s, { run: true, misses: 0, note: "" });
    const one = L.fprintStep(L.fprintStep(s, "nomatch", on), "wake", on);
    assert.deepEqual(one, { run: true, misses: 1, note: "" });
    assert.equal(L.fprintStep(s, "retry", on), s);
    assert.deepEqual(L.fprintStep(s, "unlock", on), L.FP0);
});

test("fingerprint unlock: its own PAM file asks only pam_fprintd (no password prompt)", () => {
    const fs = require("node:fs");
    const pam = fs.readFileSync(require("node:path").join(__dirname, "../assets/pam/sell-fprint"), "utf8");
    const auth = pam.split("\n").filter(l => /^\s*auth\b/.test(l));
    assert.deepEqual(auth.map(l => l.trim().split(/\s+/)[2]), ["pam_fprintd.so"]);
    assert.match(pam, /^account\s+required\s+pam_unix\.so/m);
});

test("Lock: a fingerprint unlock cancels the password check still running; one fprintd-list parser (audit 7)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "modules/lock/Lock.qml"), "utf8");
    assert.match(src, /if \(result === PamResult\.Success\) \{ if \(pam\.active\) pam\.abort\(\); root\.unlockNow\(\); return; \}/);
    assert.doesNotMatch(src, /fprintEnrolled/);
    assert.equal(L.fprintEnrolled, undefined, "one parser: lib/fprint.js parseList");
});

test("fieldState: busy > wait > error > caps > focus > idle", () => {
    const base = { busy: false, waitLeft: 0, error: false, caps: false, focus: false };
    assert.equal(L.fieldState(base), "idle");
    assert.equal(L.fieldState({ ...base, focus: true }), "focus");
    assert.equal(L.fieldState({ ...base, focus: true, caps: true }), "caps");
    assert.equal(L.fieldState({ ...base, caps: true, error: true }), "error");
    assert.equal(L.fieldState({ ...base, error: true, waitLeft: 5 }), "wait");
    assert.equal(L.fieldState({ ...base, waitLeft: 5, busy: true }), "busy");
    assert.equal(L.fieldState(null), "idle");
});

test("waitProgress: the share of the fail wait still left, 0 when none", () => {
    assert.equal(L.waitProgress(0, 0, 1000), 0);
    assert.equal(L.waitProgress(11000, 10000, 1000), 1);
    assert.equal(L.waitProgress(11000, 10000, 6000), 0.5);
    assert.equal(L.waitProgress(11000, 10000, 20000), 0);
    assert.equal(L.waitProgress(11000, 0, 1000), 0);
});

test("Lock: unlock waits for the fade-out, which a lock change cancels", () => {
    const fs = require("node:fs");
    const src = fs.readFileSync(__dirname + "/../modules/lock/Lock.qml", "utf8");
    const surf = fs.readFileSync(__dirname + "/../modules/lock/LockSurface.qml", "utf8");
    assert.equal((src.match(/root\.unlockNow\(\)/g) || []).length, 3);
    assert.doesNotMatch(src, /Success\) \{[^}]*ShellState\.locked = false/);
    assert.match(src, /id: leaveTimer; interval: Theme\.duration\([^)]*\); onTriggered: \{ root\.reset\(\); ShellState\.locked = false; \}/);
    assert.match(src, /function onLockedChanged\(\) \{\s*leaveTimer\.stop\(\);\s*root\.leaving = false;/);
    assert.match(src, /if \(busy \|\| leaving \|\| !pw\) return;/);
    assert.match(surf, /function onLeavingChanged\(\)/);
    assert.match(surf, /LK\.fieldState\(/);
});

test("signedInAgain: only a mark newer than the lock and at most ten seconds old opens it", () => {
    const L = require("../lib/lock.js");
    assert.equal(L.uptime("1234.56 99.0\n"), 1234.56);
    assert.equal(L.uptime(""), 0);
    assert.equal(L.signedInAgain("105.00\n", 100, 106), true);
    assert.equal(L.signedInAgain("99.00\n", 100, 106), false, "written before the lock");
    assert.equal(L.signedInAgain("100.00\n", 100, 106), false);
    assert.equal(L.signedInAgain("105.00\n", 100, 115.1), false, "too old");
    assert.equal(L.signedInAgain("107.00\n", 100, 106), false, "from the future");
    assert.equal(L.signedInAgain("105.00\n", 0, 106), false, "no known time of the lock");
    for (const bad of ["", "x", "105", "105.00 1", "-105.00", null]) assert.equal(L.signedInAgain(bad, 100, 106), false, String(bad));
    assert.equal(L.markPath("7"), "/run/sell-login-unlock/7");
    for (const bad of ["", "../7", "a/b", undefined, null]) assert.equal(L.markPath(bad), "");
});

test("riseOver: the card moves up just enough to clear the on-screen keyboard, never off the top", () => {
    const L = require("../lib/lock.js");
    assert.equal(L.riseOver(100, 200, 600), 0);
    assert.equal(L.riseOver(400, 300, 600), 116);
    assert.equal(L.riseOver(100, 500, 300), 92);
});
