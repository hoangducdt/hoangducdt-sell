const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const block = f => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts", f), "utf8");
    const i = s.indexOf("ARCHIVE_REGULAR=");
    const j = s.indexOf("\n}\n", s.indexOf("copy_as_caller() {", i));
    assert.ok(i >= 0 && j > i, f + ": copy_as_caller block not found");
    return s.slice(i, j + 3);
};

test("login-ctl.sh and plymouth-video.sh: copy_as_caller (+ ARCHIVE_REGULAR) byte for byte the same (F6)", () => {
    assert.equal(block("login-ctl.sh"), block("plymouth-video.sh"));
});
