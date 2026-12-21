const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const Out = require("../lib/outputs.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const prev = 'output "LG X 1" {\n    mode "2560x1080@60.000"\n    scale 1\n    position x=0 y=0\n}\n';
test("toKdl: a monitor off for now keeps its previous block (audit 5 R1#2)", () => {
    const k = Out.toKdl([{ name: "LG X 1", port: "DP-1", keep: true }, { name: "DP-3", port: "DP-3", mode: "1920x1080@60.000", scale: 1, x: 2560, y: 0 }], prev);
    assert.ok(k.includes(prev.trim()), k);
    assert.ok(!/\boff\b/.test(k), k);
});
test("toKdl: a monitor off for now with no previous block writes nothing for it", () => {
    const k = Out.toKdl([{ name: "LG X 1", port: "DP-1", keep: true }, { name: "DP-3", port: "DP-3", mode: "1920x1080@60.000", scale: 1 }], "");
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
    const p = src("modules/settings/pages/DisplayPage.qml");
    assert.match(p, /resave = DisplayProfiles\.saved/);
    assert.match(p, /if \(page\.resave\) DisplayProfiles\.save\(\); else DisplayProfiles\.refresh\(\)/);
});
