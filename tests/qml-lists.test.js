const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const files = ["modules", "services", "components"].flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true }).filter(f => f.endsWith(".qml")).map(f => path.join(d, f)));

test("a list row's own lists are never checked with Array.isArray, which says no to lists QML hands over", () => {
    assert.ok(files.length > 300);
    assert.deepStrictEqual(files.filter(f => /Array\.isArray\([^()]*modelData/.test(fs.readFileSync(path.join(root, f), "utf8"))), []);
});
