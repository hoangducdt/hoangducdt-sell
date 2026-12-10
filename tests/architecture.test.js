// audit 6 R4#F5: docs/architecture.md (the map read first, CLAUDE.md) had lost ~21 services.
// Every services/*.qml is named in all three language versions.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
test("architecture map names every service (vi / en / zh)", () => {
    const names = fs.readdirSync(path.join(root, "services")).filter(f => f.endsWith(".qml")).map(f => f.slice(0, -4));
    for (const doc of ["docs/architecture.md", "docs/architecture.En.md", "docs/architecture.Zh.md"]) {
        const s = fs.readFileSync(path.join(root, doc), "utf8");
        const missing = names.filter(n => !new RegExp("\\b" + n + "\\b").test(s));
        assert.deepEqual(missing, [], doc);
    }
});
