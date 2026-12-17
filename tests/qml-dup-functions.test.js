// A QML object with two functions of the same name does not load at all ("Duplicate method name") —
// and qmllint does not say so (6.101: a new VpnExtra.setDns hid the VPN one, the whole shell failed).
// Checked for every object: functions at the same indent with no line less indented between them
// belong to one object (6.139: two refresh() in shell.qml's aiusage IpcHandler slipped past a root-only check).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function qmlFiles(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) qmlFiles(p, out);
        else if (e.name.endsWith(".qml")) out.push(p);
    }
    return out;
}
function dupes(text) {
    const seen = {}, out = [];   // indent → names seen in the object open at that indent
    for (const line of String(text).split("\n")) {
        if (!line.trim()) continue;
        const ind = line.length - line.trimStart().length;
        for (const k of Object.keys(seen)) if (+k > ind) delete seen[k];
        const m = /^\s*function\s+([A-Za-z_]\w*)\s*\(/.exec(line);
        if (!m) continue;
        const set = seen[ind] || (seen[ind] = {});
        if (set[m[1]]) out.push(m[1]); else set[m[1]] = true;
    }
    return out;
}

test("dupes: finds a function declared twice in any one object, not across objects", () => {
    assert.deepEqual(dupes("Item {\n    Item {\n        function a() {}\n        function a() {}\n    }\n}"), ["a"]);
    assert.deepEqual(dupes("Item {\n    Item {\n        function a() {}\n    }\n    Item {\n        function a() {}\n    }\n}"), []);
    assert.deepEqual(dupes("Item {\n    function a() {}\n    function a(x) {}\n}"), ["a"]);
    assert.deepEqual(dupes("Item {\n    function a() {}\n    Item {\n    }\n    function a() {}\n}"), ["a"]);
    assert.deepEqual(dupes("Item {\n    function a() {}\n    Item {\n        function a() {}\n    }\n}"), []);
});

test("no QML object declares the same function twice", () => {
    const root = path.join(__dirname, "..");
    const bad = [];
    for (const f of qmlFiles(root, [])) for (const n of dupes(fs.readFileSync(f, "utf8"))) bad.push(path.relative(root, f) + ": " + n);
    assert.deepEqual(bad, []);
});
