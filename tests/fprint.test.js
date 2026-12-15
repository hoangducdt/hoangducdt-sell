const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const F = require("../lib/fprint.js");

test("parseList: device and enrolled fingers from `fprintd-list <user>`", () => {
    assert.deepEqual(F.parseList("Using device /net/reactivated/Fprint/Device/0\nFingerprints for user u on Goodix MOC Fingerprint Sensor (press):\n - #0: right-index-finger\n - #1: left-thumb\n"),
        { device: "Goodix MOC Fingerprint Sensor", fingers: ["right-index-finger", "left-thumb"], state: "ok" });
    assert.deepEqual(F.parseList("Using device /net/reactivated/Fprint/Device/0\nUser u has no fingers enrolled for Synaptics Sensors.\n"),
        { device: "Synaptics Sensors", fingers: [], state: "ok" });
    assert.deepEqual(F.parseList("No devices available\n"), { device: "", fingers: [], state: "nodevice" });
    assert.deepEqual(F.parseList("sh: 1: exec: fprintd-list: not found\n"), { device: "", fingers: [], state: "missing" });
    assert.deepEqual(F.parseList(" - #0: rm -rf ~\n - #1: right-thumb\n").fingers, ["right-thumb"], "only real finger names");
});

test("enrollLine: each `Enroll result:` line → progress / done / error", () => {
    assert.deepEqual(F.enrollLine("Enroll result: enroll-stage-passed"), { kind: "stage" });
    assert.deepEqual(F.enrollLine("Enroll result: enroll-retry-scan"), { kind: "retry", why: "retry-scan" });
    assert.deepEqual(F.enrollLine("Enroll result: enroll-finger-not-centered"), { kind: "retry", why: "finger-not-centered" });
    assert.deepEqual(F.enrollLine("Enroll result: enroll-completed"), { kind: "done" });
    assert.deepEqual(F.enrollLine("Enroll result: enroll-duplicate"), { kind: "fail", why: "duplicate" });
    assert.deepEqual(F.enrollLine("Enroll result: enroll-data-full"), { kind: "fail", why: "data-full" });
    assert.deepEqual(F.enrollLine("Place your finger on Goodix"), { kind: "prompt" });
    assert.equal(F.enrollLine("Using device /x"), null);
});

test("argv: only a known finger name reaches a command", () => {
    assert.deepEqual(F.enrollArgv("u", "right-thumb"), ["fprintd-enroll", "-f", "right-thumb", "u"]);
    assert.equal(F.enrollArgv("u", "--help"), null);
    assert.equal(F.deleteArgv("/s", "x; rm"), null);
    assert.deepEqual(F.deleteArgv("/s", "left-thumb"), ["python3", "-I", "/s/scripts/fprint-delete-finger.py", "left-thumb"]);
});

test("fprint-delete-finger.py refuses an unknown finger before touching D-Bus", () => {
    const r = spawnSync("python3", ["-I", path.join(__dirname, "../scripts/fprint-delete-finger.py"), "nose"], { encoding: "utf8" });
    assert.equal(r.status, 2, r.stderr);
});

// audit 7 R1#L3: fprintd answering with a D-Bus error (no permission, the daemon failing) showed
// "fprintd is not installed" — an error state of its own
test("parseList: a D-Bus error from fprintd is an error, not 'not installed' (audit 7 R1#L3)", () => {
    const F = require("../lib/fprint.js");
    assert.equal(F.parseList("Impossible to get devices: GDBus.Error:org.freedesktop.DBus.Error.AccessDenied: …\n").state, "error");
    assert.equal(F.parseList("sh: 1: exec: fprintd-list: not found\n").state, "missing");
});

// audit 7 R1#L2: the enrol scan had no parent-death signal (a shell crash left fprintd-enroll holding the
// reader) and kept running under the lock screen (whose own scan then could not claim the reader)
test("Fingerprint: the enrol scan dies with the shell and stops when the screen locks (audit 7 R1#L2)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services/Fingerprint.qml"), "utf8");
    assert.match(src, /enroller\.command = Proc\.guarded\(Proc\.run\(argv\)\);/);
    assert.match(src, /function onLockedChanged\(\) \{ if \(ShellState\.locked\) root\.cancel\(\); \}/);
});

test("fingerprints: fprintd-list cannot hang, and closing Settings stops an enrolment (audit 8 R5#F9)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    for (const f of ["services/Fingerprint.qml", "modules/lock/Lock.qml"])
        assert.match(read(f), /\["timeout", "\d+", "fprintd-list"/, f + ": fprintd-list without a timeout");
    assert.match(read("modules/settings/FingerprintEditor.qml"), /Component\.onDestruction:\s*if \(Fingerprint\.enrolling\) Fingerprint\.cancel\(\)/);
    // timeout's own "not found" still reads as fprintd missing
    assert.equal(F.parseList("timeout: failed to run command 'fprintd-list': No such file or directory\n").state, "missing");
});

// audit 9 R1-L5: fprintd-list killed by its 10 s timeout (a hung fprintd / D-Bus) prints nothing — that read
// as "fprintd is not installed". Only a "not found" says missing; nothing understood is an error.
test("fprint: no output (timed out) or output not understood is an error, not 'missing' (audit 9)", () => {
    for (const t of ["", "\n", "  \n\n", "Segmentation fault\n"]) assert.equal(F.parseList(t).state, "error", JSON.stringify(t));
    assert.equal(F.parseList("Using device /net/reactivated/Fprint/Device/0\n").state, "ok");
});
