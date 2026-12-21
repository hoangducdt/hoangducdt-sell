const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "..", "modules", "bar");

test("bar modules that bind their own root visibility expose `shown`", () => {
    const content = fs.readFileSync(path.join(dir, "BarContent.qml"), "utf8");
    const mods = [...content.matchAll(/Component \{ id: \w+C; (\w+) \{/g)].map(m => m[1] + ".qml");
    assert.ok(mods.length > 20);
    const bad = [];
    for (const f of mods) {
        const src = fs.readFileSync(path.join(dir, f), "utf8");
        if (/^ {4}visible:/m.test(src) && !/property bool shown\b/.test(src)) bad.push(f);
    }
    assert.deepEqual(bad, []);
});

test("the record slot group in BarContent exposes `shown`", () => {
    const src = fs.readFileSync(path.join(dir, "BarContent.qml"), "utf8");
    const m = src.match(/id: recordC\s*\n\s*(?:Grid|GridLayout) \{([\s\S]*?)RecordIndicator/);
    assert.ok(m, "recordC found");
    assert.match(m[1], /property bool shown\b/);
});
