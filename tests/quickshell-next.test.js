const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// audit 7: the Quickshell smoke test (quickshell-next.yml) failed for days because upstream's git
// answered 502 — it falls back to the GitHub mirror (the same commits)
test("quickshell-next: upstream's git unreachable → its GitHub mirror (audit 7)", () => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts/quickshell-next.sh"), "utf8");
    // upstream first, then the mirror, each tried again (audit 10 R3#4: a 5xx for a while turned the run red)
    assert.match(s, /for try in 1 2 3; do\n\s+for url in https:\/\/git\.outfoxxed\.me\/quickshell\/quickshell\.git https:\/\/github\.com\/quickshell-mirror\/quickshell\.git; do[\s\S]*?git clone -q "\$url" "\$src"/);
});
