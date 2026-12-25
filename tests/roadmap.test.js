const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

test("every section of the roadmap says where it stands: open items, or a line that it is done; never empty", () => {
    for (const f of ["ROADMAP.md", "ROADMAP.En.md", "ROADMAP.Zh.md"]) {
        const parts = fs.readFileSync(path.join(__dirname, "..", f), "utf8").split(/^## /m).slice(1);
        assert.ok(parts.length > 3, f);
        const empty = parts.filter(p => /^\d/.test(p) && !/^- \S/m.test(p)).map(p => p.split("\n")[0]);
        assert.deepEqual(empty, [], f);
    }
});
