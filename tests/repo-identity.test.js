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
// forks) the test is skipped, saying so — but not in an audit (SELL_AUDIT=1): there it fails, an audit with
// C.6 unchecked is not complete (audit 6.160.8 R2-01).
const os = require("node:os");
const dflt = path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local/state"), "hoangducdt-dev/private-patterns.txt");
const list = process.env.SELL_PRIVATE_PATTERNS || (fs.existsSync(dflt) ? dflt : "");
const root = path.join(__dirname, "..");
// -a: binary files too (a tracked .pyc carried a private drive path past -I — audit 5 R2#5)
const scan = (dir, patterns) => spawnSync("git", ["-C", dir, "grep", "-naE", "-f", patterns], { encoding: "utf8" });

test("tracked files carry no private machine identity", { skip: !list && !process.env.SELL_AUDIT && "C.6 NOT CHECKED: no private pattern file (SELL_PRIVATE_PATTERNS or " + dflt + ")" }, () => {
    assert.ok(fs.existsSync(list), `pattern file missing: ${list}`);
    const r = scan(root, list);
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    assert.equal(r.stdout, "", "private identity found:\n" + r.stdout);
});

// The same check without the private file: tests/c6-hashes.txt holds only a salted scrypt of the private tokens,
// so it runs on CI and in cloud sessions too — where commits are made and the pattern file never is
// (audit 7 R2#M4). Every word of every tracked text file and of HEAD's commit metadata is hashed.
const C6 = require("../scripts/c6-hash.js");
const hashes = () => new Set(fs.readFileSync(path.join(root, "tests/c6-hashes.txt"), "utf8").split("\n").map(l => l.trim()).filter(l => /^[0-9a-f]{64}$/.test(l)));
function hashedHits(dir, set) {
    const hits = [];
    // each word hashed once: scrypt is slow on purpose, and most words recur in many files
    const memo = new Map();
    const seen = w => { let h = memo.get(w); if (h === undefined) { h = set.has(C6.hash(w)); memo.set(w, h); } return h; };
    const files = spawnSync("git", ["-C", dir, "ls-files", "-z"], { encoding: "utf8" }).stdout.split("\0").filter(Boolean);
    for (const f of files) {
        let t;
        try {
            const b = fs.readFileSync(path.join(dir, f)); if (b.length > 4 << 20) continue;
            const l = b.toString("latin1");
            // a binary: its printable runs only, like strings(1) — a path kept in a .pyc is one; the rest of an image
            // is ~300k junk "words", each a slow hash
            t = l.includes("\0") ? (l.match(/[\x20-\x7e]{6,}/g) || []).join("\n") : b.toString("utf8");
        } catch (e) { continue; }
        for (const w of new Set(C6.words(t))) if (seen(w)) hits.push(f);
    }
    const log = spawnSync("git", ["-C", dir, "log", "HEAD", "--format=%an %cn %B"], { encoding: "utf8" }).stdout;
    for (const w of new Set(C6.words(log))) if (seen(w)) hits.push("(commit metadata)");
    return [...new Set(hits)];
}
test("tracked files and commit metadata carry no hashed private token (C.6 everywhere, audit 7 R2#M4)", (t) => {
    const set = hashes();
    // (no token listed: reported as skipped — it passed before, saying nothing was checked only in a
    // diagnostic line nobody reads, audit 8 R2#M2)
    if (!set.size) { t.skip("no extra hashed token listed (optional: scripts/c6-hash.js) — this machine's own identity is checked by the c6-local test below"); return; }
    assert.deepEqual(hashedHits(root, set), [], "private token found (file names only — the token is private)");
});
// 4.35.1 (audit 9 R2-M4): a plain sha256 of a short token (a host or login name) is reversed with a dictionary in
// no time, and the same for every repo; the hash is now scrypt with this repo pair's salt — costly per guess, cheap
// enough for the scan (~0.1 ms a word)
test("c6-hash: salted scrypt, not a plain sha256", () => {
    const crypto = require("node:crypto");
    assert.ok(C6.SALT && C6.SALT.length >= 8);
    assert.notEqual(C6.hash("kestrel-box"), crypto.createHash("sha256").update("kestrel-box").digest("hex"));
    assert.equal(C6.hash("kestrel-box"), crypto.scryptSync("kestrel-box", C6.SALT, 32, C6.COST).toString("hex"));
    assert.equal(C6.hash("Kestrel-Box"), C6.hash("kestrel-box"));
    assert.match(C6.hash("x"), /^[0-9a-f]{64}$/);
});
test("the hashed scan finds a token in a file and in a commit message (audit 7 R2#M4)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "c6x-"));
    const git = (...a) => spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", "-c", "user.name=A", "-c", "user.email=1+a@users.noreply.github.com", ...a], { encoding: "utf8" });
    git("init", "-q");
    fs.writeFileSync(path.join(d, "a.txt"), "monitor ZQ-77AB12 on port\n");
    git("add", "a.txt"); git("commit", "-q", "-m", "first");
    assert.deepEqual(hashedHits(d, new Set([C6.hash("zq-77ab12")])), ["a.txt"]);
    // inside a binary file too (a .pyc once kept a private drive path)
    fs.writeFileSync(path.join(d, "b.bin"), Buffer.concat([Buffer.from([0, 1, 2, 0xff]), Buffer.from("/mnt/Vault-X9 data"), Buffer.from([0, 7])]));
    git("add", "b.bin"); git("commit", "-q", "-m", "bin");
    assert.deepEqual(hashedHits(d, new Set([C6.hash("vault-x9")])), ["b.bin"]);
    git("commit", "-q", "--allow-empty", "-m", "on host kestrel-box");
    assert.deepEqual(hashedHits(d, new Set([C6.hash("Kestrel-Box")])), ["(commit metadata)"]);
    fs.rmSync(d, { recursive: true, force: true });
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
// No exception list: the web merges that carried the real email (sell #2, dot #1) were rewritten to
// the noreply address on main before v1.0.0 (2026-12-14). One here again → fix the account setting
// ("Keep my email addresses private") and rewrite that commit; never list it.
// On a pull request CI checks GitHub's trial merge (refs/pull/N/merge), authored with the account's
// primary email: with that setting off, this fails before anything is merged (2026-12-15) — turn it on
// and push again (a re-run keeps the same trial merge).
const NOREPLY = /^(?:[^@\s]+@users\.noreply\.github\.com|noreply@github\.com)$/;
// Only what this checkout is (HEAD): a clone fetched before the 2026-12-14 history reset keeps the old
// commits under its stale main / origin/main, and `--all` made the test fail there for good, with advice
// that did not apply (audit 7 R1#M6). Those refs are reported with the way to drop them; pushing one
// back is refused by the pre-push hook anyway (personal address).
function badEmails(dir, refs = ["HEAD"]) {
    const r = spawnSync("git", ["-C", dir, "log", ...refs, "--format=%H %ae %ce"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.split("\n").filter(Boolean).map(l => l.split(" "))
        .filter(([h, a, c]) => !(NOREPLY.test(a) && NOREPLY.test(c))).map(([h]) => h);
}
const allowEmail = spawnSync("git", ["-C", root, "config", "--bool", "gitguard.allowEmail"], { encoding: "utf8" }).stdout.trim() === "true";
test("every author / committer email in the history is a GitHub noreply one (audit 6 R2#H1)", { skip: allowEmail && "gitguard.allowEmail is set" }, () => {
    assert.deepEqual(badEmails(root), [], "commits carrying an email that is not a GitHub noreply address (hashes only — the address is private)");
});
test("other refs of this clone: commits with a real address are reported, with how to drop them (audit 7 R1#M6)", (t) => {
    const stale = badEmails(root, ["--all", "--not", "HEAD"]);
    if (stale.length) t.diagnostic(`${stale.length} commit outside HEAD carry a non-noreply address (refs left from before the history reset): ` +
        "git fetch --prune origin && git branch -f main origin/main && git reflog expire --expire=now --all && git gc --prune=now");
});
test("the history email check sees a real address (audit 6 R2#H1)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "c6h-"));
    const git = (...a) => spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf8" });
    git("init", "-q");
    const id = (n, e) => ["-c", "user.name=" + n, "-c", "user.email=" + e];
    spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...id("A", "1+a@users.noreply.github.com"), "commit", "-q", "--allow-empty", "-m", "ok"]);
    spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...id("B", "b@example.org"), "commit", "-q", "--allow-empty", "-m", "bad"]);
    const bad = badEmails(d);
    // a commit only on another ref: not HEAD's, but seen by the stale-ref report
    const side = spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", ...id("C", "c@example.org"), "commit-tree", "-m", "side", "HEAD^{tree}"], { encoding: "utf8" }).stdout.trim();
    spawnSync("git", ["-C", d, "update-ref", "refs/heads/old", side]);
    const head = badEmails(d), other = badEmails(d, ["--all", "--not", "HEAD"]);
    fs.rmSync(d, { recursive: true, force: true });
    assert.equal(bad.length, 1);
    assert.equal(head.length, 1, "the stale ref is not HEAD's");
    assert.equal(other.length, 1);
});
// …and the names / messages of the commits carry no private identity either (C.6 on the metadata)
test("commit metadata carries no private machine identity", { skip: !list && !process.env.SELL_AUDIT && "C.6 NOT CHECKED: no private pattern file" }, () => {
    const log = spawnSync("git", ["-C", root, "log", "HEAD", "--format=%H%n%an%n%cn%n%B"], { encoding: "utf8" }).stdout;
    const r = spawnSync("grep", ["-nE", "-f", list], { input: log, encoding: "utf8" });
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    assert.equal(r.stdout, "", "private identity in commit metadata:\n" + r.stdout);
});

// 4.35.1: C.6 on every machine without anyone listing anything — the machine running the tests reads its own
// identity (host and login names, machine-id, IP / MAC, disk UUIDs, private mount paths, monitor serials) and
// looks for it in the repo. A hand-made list only ever covered the one machine of the one person who made it.
const L = (() => { try { return require("../scripts/c6-local.js"); } catch (e) { return null; } })();
test("c6-local: tokens kept are this machine's own, whole words, not public, not generic", () => {
    assert.ok(L, "scripts/c6-local.js missing");
    const t = L.pick([["host", "kestrel-box"], ["user", "octo"], ["user", "runner"], ["host", "localhost"], ["label", "D"],
        ["ip", "10.1.2.3"], ["mount", "/mnt/Vault-X9/"], ["host", "acme-shell"]], ["octo", "acme-shell"]);
    assert.deepEqual(t.map(x => x[1]), ["kestrel-box", "10.1.2.3", "/mnt/Vault-X9/"]);
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "c6l-"));
    const git = (...a) => spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", "-c", "user.name=A", "-c", "user.email=1+a@users.noreply.github.com", ...a], { encoding: "utf8" });
    git("init", "-q");
    fs.writeFileSync(path.join(d, "a.txt"), "ssh kestrel-boxes; 10.1.2.30\n");
    fs.writeFileSync(path.join(d, "b.txt"), "cd /mnt/Vault-X9/data on Kestrel-Box\n");
    git("add", "."); git("commit", "-q", "-m", "x");
    assert.deepEqual(L.scan(d, t).map(h => h.file + " " + h.kind), ["b.txt host", "b.txt mount"]);
    git("commit", "-q", "--allow-empty", "-m", "from 10.1.2.3");
    assert.deepEqual(L.scan(d, t).map(h => h.file + " " + h.kind), ["b.txt host", "b.txt mount", "(commit metadata) ip"]);
    fs.rmSync(d, { recursive: true, force: true });
});
// (not on CI: a build machine is nobody's, and its own names — the "tester" login CI makes — are in the docs)
test("tracked files and commit messages carry none of this machine's identity (C.6, any machine — 4.35.1)", { skip: !!(process.env.CI || process.env.GITHUB_ACTIONS) && "CI: a build machine's identity is nobody's" }, () => {
    assert.ok(L, "scripts/c6-local.js missing");
    const toks = L.pick(L.collect(), L.publicWords(root));
    // (the hit's kind and file only: the value is what must stay private)
    assert.deepEqual(L.scan(root, toks).map(h => h.file + " " + h.kind), []);
});

// audit 10 R2#10: C.6 read only the EDID's text serial (descriptor 0xff); monitors that have none carry
// it in bytes 12–15, and niri prints that as 0x%08X — the very key the shell writes into config.json
// ("make model serial"). Saved Wi-Fi names and the weather place / coordinates were not read either.
test("c6-local: the EDID's numeric serial as niri prints it, niri's own names, saved SSIDs, the weather coordinates (audit 10 R2#10)", () => {
    const e = Buffer.alloc(128);
    e.writeUInt32LE(0x00C0FFEE, 12);
    assert.deepEqual(L.edidSerials(e), ["0x00C0FFEE"]);
    for (const n of [1, 0x01010101, 0x55555555]) { e.writeUInt32LE(n, 12); assert.deepEqual(L.edidSerials(e), [], "generic " + n); }
    const t = Buffer.alloc(128);
    t.set([0, 0, 0, 0xff, 0], 54); t.write("ZX42Q7\n  ", 59, "latin1");
    assert.deepEqual(L.edidSerials(t), ["ZX42Q7"]);
    assert.deepEqual(L.edidSerials(Buffer.alloc(128)), [], "no serial: nothing");
    assert.deepEqual(L.niriTokens({ "DP-1": { make: "Acme Displays", model: "AX27", serial: "0x00C0FFEE" }, "HDMI-A-1": { make: "X", model: "Y", serial: "Unknown" },
        "DP-2": { make: "X", model: "Y", serial: "0x01010101" } }),
        [["monitor-serial", "0x00C0FFEE"], ["monitor", "Acme Displays AX27 0x00C0FFEE"]]);
    assert.deepEqual(L.ssidTokens("Home Wifi 5G:802-11-wireless\nWired connection 1:802-3-ethernet\nlo:loopback\n"), [["ssid", "Home Wifi 5G"]]);
    assert.deepEqual(L.configTokens({ weather: { city: "Đà Lạt", coords: { lat: 11.94, lon: 108.44 }, cities: ["Huế"] } }),
        [["coords", "11.94,108.44"], ["coords", "11.94, 108.44"]]);
    assert.deepEqual(L.configTokens({}), []);
});
