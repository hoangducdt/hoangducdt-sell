const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const dir = path.join(root, ".github/workflows");

test("every Go program a workflow names is there (a renamed one leaves CI red)", () => {
    let seen = 0;
    for (const f of fs.readdirSync(dir)) {
        let at = ".";
        for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
            const w = /working-directory:\s*(\S+)/.exec(line);
            if (w) at = w[1];
            for (const m of line.matchAll(/\s(\.\/cmd\/[\w-]+)/g)) { seen++; assert.ok(fs.existsSync(path.join(root, at, m[1])), f + ": " + m[1]); }
        }
    }
    assert.ok(seen > 0);
});
