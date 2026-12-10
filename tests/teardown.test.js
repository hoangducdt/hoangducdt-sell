// 4.17: when the shell stops, Quickshell interrupts JavaScript before it destroys the singletons, so a
// singleton binding that re-runs then yields undefined ("Unable to assign [undefined] to …"). PipeWire
// keeps changing in that window: services read its lists from PwLists (handler-copied) and track the
// objects their bindings read themselves (docs/4.17-teardown-warnings.md).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "..", "services");
const src = f => fs.readFileSync(path.join(dir, f), "utf8");
// a binding: `[readonly] property T name: …` or `name: …` (object member), not a line inside a function
const isBinding = line => /^\s*(readonly\s+)?property\s+[\w<>.]+\s+\w+\s*:/.test(line) || /^\s*(PwObjectTracker\s*\{\s*)?\w+\s*:\s*\S/.test(line) && !/^\s*(const|let|var|return)\b/.test(line);

test("no service binds PipeWire's live lists (only PwLists copies them, by handlers)", () => {
    const bad = [];
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".qml") && f !== "PwLists.qml")) {
        src(f).split("\n").forEach((line, i) => {
            if (/Pipewire\.(nodes|linkGroups)\.values/.test(line) && isBinding(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
        });
    }
    assert.deepEqual(bad, []);
});

test("PwLists updates its copies in signal handlers, not bindings", () => {
    const s = src("PwLists.qml");
    assert.match(s, /property var nodes: \[\]/);
    assert.match(s, /property var linkGroups: \[\]/);
    assert.match(s, /function onValuesChanged\(\): void \{ root\.nodes = Pipewire\.nodes\.values; \}/);
    assert.match(s, /function onValuesChanged\(\): void \{ root\.linkGroups = Pipewire\.linkGroups\.values; \}/);
});

test("Audio tracks every device node its outputs / outputLabel read (not only the default sink / source)", () => {
    const s = src("Audio.qml");
    assert.match(s, /readonly property var devices: PwLists\.nodes\.filter\(n => n\.audio && !n\.isStream\)/);
    assert.match(s, /PwObjectTracker \{ objects: root\.devices \}/);
    assert.match(s, /PwObjectTracker \{ objects: PwLists\.linkGroups \}/);
    // Privacy keeps its groups and their nodes bound itself
    assert.match(src("Privacy.qml"), /readonly property var groups: PwLists\.linkGroups/);
    assert.match(src("Privacy.qml"), /PwObjectTracker \{ objects: root\.groups \}/);
});
