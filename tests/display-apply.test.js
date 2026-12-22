const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const Out = require("../lib/outputs.js");
const Kdl = require("../lib/kdl.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const prev = 'output "LG X 1" {\n    mode "2560x1080@60.000"\n    scale 1\n    position x=0 y=0\n}\n';
test("toKdl: a monitor off for now keeps its previous block (audit 5 R1#2)", () => {
    const k = Out.toKdl([{ name: "LG X 1", port: "DP-1", keep: true }, { name: "DP-3", port: "DP-3", mode: "1920x1080@60.000", scale: 1, x: 2560, y: 0 }], prev, Kdl);
    assert.ok(k.includes(prev.trim()), k);
    assert.ok(!/\boff\b/.test(k), k);
});
test("toKdl: a monitor off for now with no previous block writes nothing for it", () => {
    const k = Out.toKdl([{ name: "LG X 1", port: "DP-1", keep: true }, { name: "DP-3", port: "DP-3", mode: "1920x1080@60.000", scale: 1 }], "", Kdl);
    assert.ok(!k.includes("LG X 1"), k);
});
test("Settings → Displays: Apply marks monitors that are off as keep, never off", () => {
    const s = src("modules/settings/pages/DisplayPage.qml");
    assert.match(s, /outputs\[n\]\.logical \? editOf\(n\) : \{ name: n, keep: true \}/);
    assert.doesNotMatch(s, /off: true/);
});

test("DisplayProfiles.save re-reads the outputs before capturing (audit 5 R3#1)", () => {
    const s = src("services/DisplayProfiles.qml");
    assert.match(s, /function save\(\): void \{[^}]*_saveNext = true;[^}]*lister\.rerun\(\)/);
    assert.match(s, /onStreamFinished: \{[\s\S]*if \(root\._saveNext\) \{ root\._saveNext = false; root\._capture\(\); \}/);
    const a = src("services/DisplayApply.qml");
    assert.match(a, /resave = DisplayProfiles\.saved/);
    assert.match(a, /if \(root\.resave\) DisplayProfiles\.save\(\); else DisplayProfiles\.refresh\(\)/);
});

test("DisplayApply: a risky change is written only after Keep, and goes back by itself (6.165.2)", () => {
    const a = src("services/DisplayApply.qml");
    const start = a.slice(a.indexOf("function start("), a.indexOf("function keep("));
    assert.match(start, /if \(risky\) \{ pending = job;[^}]*\}\s*else _write\(job\)/);
    assert.match(a, /onTriggered: if \(--root\.left <= 0\) root\.revert\(\)/);
    assert.doesNotMatch(a.slice(a.indexOf("function revert("), a.indexOf("function _write(")), /setText|_write/);
});

test("DisplayApply: the text is built from the file as it is when it is written, through the writer that checks and backs up (audit 12 R1#21, R3#1)", () => {
    const a = src("services/DisplayApply.qml");
    assert.match(a, /store\.edit\("outputs", t => Out\.toKdl\(outs, t, Kdl, NiriConf\.userKdl\)\)/);
    assert.match(a, /niri-cfg-write\.sh", files\[k\], "--expect", md5\]/);
    assert.doesNotMatch(a, /setText/);
    assert.doesNotMatch(src("modules/settings/pages/DisplayPage.qml"), /toKdl/);
});

test("DisplayApply: a write that fails puts the screens back and says why (audit 12 R1#2)", () => {
    const a = src("services/DisplayApply.qml");
    const failed = a.slice(a.indexOf("function _failed("), a.indexOf("function _saved("));
    assert.match(failed, /DisplayProfiles\.run\(u\)/);
    assert.match(failed, /message = /);
    assert.match(a, /onJobDone: if \(store\.messageOk\) root\._saved\(\); else root\._failed\(store\.message\)/);
});

test("notInEffect: a saved setting niri does not use is noticed (audit 12 R3#2)", () => {
    const raw = { "DP-1": { modes: [{ width: 1920, height: 1080, refresh_rate: 60000 }], current_mode: 0, logical: { scale: 1, transform: "Normal" } } };
    const o = { name: "M", port: "DP-1", mode: "1920x1080@60.000", scale: 1 };
    assert.deepEqual(Out.notInEffect([o], raw), []);
    assert.deepEqual(Out.notInEffect([Object.assign({}, o, { scale: 1.5 })], raw), ["DP-1"]);
    assert.deepEqual(Out.notInEffect([Object.assign({}, o, { transform: "90" })], raw), ["DP-1"]);
    assert.deepEqual(Out.notInEffect([{ name: "X", port: "HDMI-A-1", scale: 2 }], raw), []);
});
