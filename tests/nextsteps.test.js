// 4.16.1 (audit 3 R4#2/R3#4): what the installer couldn't do (a Microsoft sign-in, the rclone drive)
// is listed by id in a state file; the shell shows it with its own words and builds the command.
const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/nextsteps.js");

test("parse: known ids, once each, in order; unknown ids and junk skipped", () => {
    assert.deepEqual(N.parse("onedrive-login\nweird\n\nonedrive-mount\nonedrive-login\n  onedrive-mount  \n").map(s => s.id), ["onedrive-login", "onedrive-mount"]);
    assert.deepEqual(N.parse(""), []);
    assert.deepEqual(N.parse(null), []);
    for (const s of N.parse("onedrive-login\nonedrive-mount")) { assert.ok(s.title); assert.ok(s.desc); assert.ok(s.icon); }
});

test("without: drops one id, keeps the rest (and unknown lines, a newer installer's)", () => {
    assert.equal(N.without("onedrive-login\nfuture-thing\nonedrive-mount\n", "onedrive-login"), "future-thing\nonedrive-mount\n");
    assert.equal(N.without("onedrive-login\n", "onedrive-login"), "");
});

test("command: built by the shell (the file holds only ids); dot dir as an argument, never in script text", () => {
    assert.deepEqual(N.command("onedrive-login", { dot: "/d", terminal: "kitty", closeText: "Xong" }), ["onedrivegui"]);
    const m = N.command("onedrive-mount", { dot: "/my dot", terminal: "foot", closeText: "Xong" });
    assert.equal(m[0], "foot");
    assert.equal(m[m.length - 2], "/my dot/scripts/onedrive.sh");
    assert.equal(m[m.length - 1], "--mount-only");
    assert.equal(N.command("onedrive-mount", { dot: "", terminal: "kitty" }), null, "no installer found: nothing to run");
    assert.equal(N.command("nope", { dot: "/d" }), null);
});

test("every step's words have en/zh", () => {
    const I = require("../lib/i18n.js");
    for (const s of N.parse(Object.keys(N.STEPS).join("\n"))) for (const w of [s.title, s.desc]) assert.ok(I.DICT[w], "en/zh for: " + w);
});
