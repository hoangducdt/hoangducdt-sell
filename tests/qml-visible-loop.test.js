const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// `visible: … visibleChildren …` deadlocks: a child's `visible` reads its EFFECTIVE visibility, so
// once the item (or an ancestor) is hidden its children read false, visibleChildren is empty and the
// item never comes back (audit 3 R4#1: bar.enabled false→true left the bar blank until restart).
// Bind to the children's own condition instead (e.g. a `want` property on each).
test("no `visible:` binding built on visibleChildren (hides itself for good)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml")) fs.readFileSync(p, "utf8").split("\n").forEach((l, i) => {
            if (/^\s*visible\s*:.*\bvisibleChildren\b/.test(l)) bad.push(`${path.relative(root, p)}:${i + 1}`); }); } };
    walk(root);
    assert.deepEqual(bad, []);
});
