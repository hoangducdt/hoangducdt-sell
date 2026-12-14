const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// audit 7: the Quickshell smoke test (quickshell-next.yml) failed for days because upstream's git
// answered 502 — it falls back to the GitHub mirror (the same commits)
test("quickshell-next: upstream's git unreachable → its GitHub mirror (audit 7)", () => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts/quickshell-next.sh"), "utf8");
    assert.match(s, /git clone -q https:\/\/git\.outfoxxed\.me\/quickshell\/quickshell\.git "\$src" 2>\/dev\/null \|\| \{[\s\S]*?git clone -q https:\/\/github\.com\/quickshell-mirror\/quickshell\.git "\$src"/);
});
