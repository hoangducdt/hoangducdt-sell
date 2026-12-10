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

// audit 6 R2#H1: a pull request merged on GitHub's web page carried the account's real email into the
// public history — on GitHub's server, where no hook of ours runs. Every author / committer must be a
// GitHub noreply address (or GitHub itself, the committer of web merges). CI runs this after such a
// merge lands. A fork whose owner allows their own email (git-guard's `gitguard.allowEmail`) skips it.
// KNOWN: web merges from before "Keep my email addresses private" was on; they go with the history
// reset at the end of the project (4.3.1) — never add to this list, fix the account setting instead.
const KNOWN = new Set(["1fdd2e4f1ff57365a1a533daa262ae94a8fca3fb", "2a28858149c4c9a88828ba8e386a06ebca7f9ab2"]);
const NOREPLY = /^(?:[^@\s]+@users\.noreply\.github\.com|noreply@github\.com)$/;
function badEmails(dir) {
    const r = spawnSync("git", ["-C", dir, "log", "--all", "--format=%H %ae %ce"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.split("\n").filter(Boolean).map(l => l.split(" "))
        .filter(([h, a, c]) => !KNOWN.has(h) && !(NOREPLY.test(a) && NOREPLY.test(c))).map(([h]) => h);
}
const allowEmail = spawnSync("git", ["-C", root, "config", "--bool", "gitguard.allowEmail"], { encoding: "utf8" }).stdout.trim() === "true";
test("every author / committer email in the history is a GitHub noreply one (audit 6 R2#H1)", { skip: allowEmail && "gitguard.allowEmail is set" }, () => {
    assert.deepEqual(badEmails(root), [], "commits carrying an email that is not a GitHub noreply address (hashes only — the address is private)");
});
test("the history email check sees a real address (audit 6 R2#H1)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "c6h-"));
    const git = (...a) => spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf8" });
    git("init", "-q");
    const id = (n, e) => ["-c", "user.name=" + n, "-c", "user.email=" + e];
    spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...id("A", "1+a@users.noreply.github.com"), "commit", "-q", "--allow-empty", "-m", "ok"]);
    spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...id("B", "b@example.org"), "commit", "-q", "--allow-empty", "-m", "bad"]);
    const bad = badEmails(d);
    fs.rmSync(d, { recursive: true, force: true });
    assert.equal(bad.length, 1);
});
// …and the names / messages of the commits carry no private identity either (C.6 on the metadata)
test("commit metadata carries no private machine identity", { skip: !list && "C.6 NOT CHECKED: no private pattern file" }, () => {
    const log = spawnSync("git", ["-C", root, "log", "--all", "--format=%H%n%an%n%cn%n%B"], { encoding: "utf8" }).stdout;
    const r = spawnSync("grep", ["-nE", "-f", list], { input: log, encoding: "utf8" });
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    assert.equal(r.stdout, "", "private identity in commit metadata:\n" + r.stdout);
});
