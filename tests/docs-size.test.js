const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const docs = path.join(__dirname, "..", "docs");

test("docs: every section file is ≤ 120 lines and ≤ 15 360 bytes", () => {
    const over = [];
    for (const f of fs.readdirSync(docs)) {
        if (!/^\d+(\.\d+)*-.*\.md$/.test(f) || /\.(En|Zh)\.md$/.test(f)) continue;
        const s = fs.readFileSync(path.join(docs, f));
        const lines = s.toString("utf8").split("\n").length - (s.at(-1) === 10 ? 1 : 0);
        if (lines > 120 || s.length > 15360) over.push(`${f}: ${lines} lines, ${s.length} B`);
    }
    assert.deepEqual(over, [], "split into sub-sections (AGENTS.md E.3)");
});
