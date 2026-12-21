const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

test("quickshell-next: upstream's git unreachable → its GitHub mirror (audit 7)", () => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts/quickshell-next.sh"), "utf8");
    assert.match(s, /for try in 1 2 3; do\n\s+for url in https:\/\/git\.outfoxxed\.me\/quickshell\/quickshell\.git https:\/\/github\.com\/quickshell-mirror\/quickshell\.git; do[\s\S]*?git clone -q "\$url" "\$src"/);
});
