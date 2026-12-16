// A QML object with two functions of the same name does not load at all ("Duplicate method name") —
// and qmllint does not say so (6.101: a new VpnExtra.setDns hid the VPN one, the whole shell failed).
// Checked for each file's root object (its members sit at 4 spaces).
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
    const seen = {}, out = [];
    for (const m of String(text).matchAll(/^ {4}function\s+([A-Za-z_]\w*)\s*\(/gm)) {
        if (seen[m[1]]) out.push(m[1]); else seen[m[1]] = true;
    }
    return out;
}

test("dupes: finds a root function declared twice, not ones in nested objects", () => {
    assert.deepEqual(dupes("Item {\n    function a() {}\n    function a(x) {}\n}"), ["a"]);
    assert.deepEqual(dupes("Item {\n    function a() {}\n    Item {\n        function a() {}\n    }\n}"), []);
});

test("no QML file declares the same root function twice", () => {
    const root = path.join(__dirname, "..");
    const bad = [];
    for (const f of qmlFiles(root, [])) for (const n of dupes(fs.readFileSync(f, "utf8"))) bad.push(path.relative(root, f) + ": " + n);
    assert.deepEqual(bad, []);
});
