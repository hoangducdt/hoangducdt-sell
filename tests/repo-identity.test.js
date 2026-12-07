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
// -a: binary files too (a tracked .pyc carried a private drive path past -I — audit 5 R2#5)
const scan = (dir, patterns) => spawnSync("git", ["-C", dir, "grep", "-naE", "-f", patterns], { encoding: "utf8" });

test("tracked files carry no private machine identity", { skip: !list && "C.6 NOT CHECKED: no private pattern file (SELL_PRIVATE_PATTERNS or " + dflt + ")" }, () => {
    assert.ok(fs.existsSync(list), `pattern file missing: ${list}`);
    const r = scan(root, list);
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    assert.equal(r.stdout, "", "private identity found:\n" + r.stdout);
});

test("no log files tracked (a stray pub.log was committed once — audit 3 R1#13)", () => {
    const r = spawnSync("git", ["-C", root, "ls-files", "*.log"], { encoding: "utf8" });
    assert.equal(r.stdout, "");
    assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /^\*\.log$/m);
});

test("the identity scan reads binary files (audit 5 R2#5)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "c6-"));
    const git = (...a) => spawnSync("git", ["-C", d, ...a], { encoding: "utf8" });
    git("init", "-q");
    fs.writeFileSync(path.join(d, "x.pyc"), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from("/mnt/ZZ/private-spot"), Buffer.from([0])]));
    git("add", "-f", "x.pyc");
    fs.writeFileSync(path.join(d, "pat"), "ZZ/private-spot\n");
    const r = scan(d, path.join(d, "pat"));
    fs.rmSync(d, { recursive: true, force: true });
    assert.match(r.stdout, /x\.pyc/);
});

test("no Python bytecode tracked, and it is ignored (audit 5 R2#5)", () => {
    const r = spawnSync("git", ["-C", root, "ls-files", "*.pyc", "*__pycache__*"], { encoding: "utf8" });
    assert.equal(r.stdout, "");
    assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /^__pycache__\/$/m);
});
