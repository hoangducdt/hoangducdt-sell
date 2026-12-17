// AGENTS.md E.3: a section file (docs/X.Y-*.md, the Vietnamese original) is at most 120 lines and
// 15 KB — over it, split into sub-sections (X.Y.1…) before writing on (audit 10 R4#8: the audit
// checklist had grown past it unnoticed)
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
