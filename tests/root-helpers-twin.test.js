// The two root helpers (sddm-install.sh, plymouth-video.sh) each carry the same copy_as_caller (root
// reads a folder the user controls only through tar run as the user — audit 3 R2#1, audit 5 R2#1).
// They are kept standalone on purpose (5.70: run through pkexec from /usr/lib/hoangducdt, a shared
// file would be one more root-owned file to install, check for staleness and package); this test
// is what keeps them the same: a fix made in one and not the other fails here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const block = f => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts", f), "utf8");
    const i = s.indexOf("# Read a folder the user controls AS THE USER");
    const j = s.indexOf("\n}\n", s.indexOf("copy_as_caller() {", i));
    assert.ok(i >= 0 && j > i, f + ": copy_as_caller block not found");
    return s.slice(i, j + 3);
};

test("sddm-install.sh and plymouth-video.sh: copy_as_caller (+ its comment and ARCHIVE_REGULAR) byte for byte the same", () => {
    assert.equal(block("sddm-install.sh"), block("plymouth-video.sh"));
});
