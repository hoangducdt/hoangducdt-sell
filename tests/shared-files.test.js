// Files kept byte-identical in hoangducdt-sell and hoangducdt-dot (audit 6 R1#L7: dev/vinput.c had
// drifted). Checked when the other repo is checked out beside this one (a dev machine); skipped in CI.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const SHARED = ["scripts/git-guard.js", "tests/gitguard.test.js", "tests/shared-files.test.js", "scripts/c6-hash.js", "tests/c6-hashes.txt", "tests/repo-identity.test.js",
    ".githooks/pre-push", ".githooks/commit-msg", ".githooks/pre-commit", ".githooks/pre-merge-commit", ".githooks/reference-transaction",
    "dev/vinput.c", "dev/vinput-build.sh", "dev/virtual-keyboard-unstable-v1.xml", "dev/wlr-virtual-pointer-unstable-v1.xml",
    "docs/4.3-pre-release-audit.md", "docs/4.3-pre-release-audit.En.md", "docs/4.3-pre-release-audit.Zh.md"];
const other = ["hoangducdt-dot", "hoangducdt-sell"].map(n => path.join(root, "..", n))
    .find(d => fs.existsSync(path.join(d, "scripts/git-guard.js")) && fs.realpathSync(d) !== fs.realpathSync(root));

test("files shared by the two repos are identical", { skip: !other && "the other repo is not beside this one" }, () => {
    const diff = SHARED.filter(f => !fs.readFileSync(path.join(root, f)).equals(fs.readFileSync(path.join(other, f))));
    assert.deepEqual(diff, []);
});
