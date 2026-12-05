const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

// C.6: no machine identity (monitor serials, hostname, LAN IP, private drive paths…) in tracked files.
// The forbidden values themselves are private, so they are never written into the repo: point
// SELL_PRIVATE_PATTERNS at a local file with one extended regex per line (see CLAUDE.local.md), or
// keep it at $XDG_STATE_HOME/hoangducdt-dev/private-patterns.txt, found without the variable (it was
// lost once and C.6 then went unchecked for a whole audit round — audit 4 R2#3). Without either (CI,
// forks) the test is skipped, saying so.
const os = require("node:os");
const dflt = path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local/state"), "hoangducdt-dev/private-patterns.txt");
const list = process.env.SELL_PRIVATE_PATTERNS || (fs.existsSync(dflt) ? dflt : "");
const root = path.join(__dirname, "..");

test("tracked files carry no private machine identity", { skip: !list && "C.6 NOT CHECKED: no private pattern file (SELL_PRIVATE_PATTERNS or " + dflt + ")" }, () => {
    assert.ok(fs.existsSync(list), `pattern file missing: ${list}`);
    const r = spawnSync("git", ["-C", root, "grep", "-nIE", "-f", list], { encoding: "utf8" });
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    assert.equal(r.stdout, "", "private identity found:\n" + r.stdout);
});

test("no log files tracked (a stray pub.log was committed once — audit 3 R1#13)", () => {
    const r = spawnSync("git", ["-C", root, "ls-files", "*.log"], { encoding: "utf8" });
    assert.equal(r.stdout, "");
    assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /^\*\.log$/m);
});
