const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const F = require("../lib/filesearch.js");

test("parse: paths under home → name / dir with ~; hidden parts and outside paths dropped; doubles once", () => {
    const out = ["/home/u/Documents/report.pdf", "/home/u/.cache/report.tmp", "/home/u/Documents/report.pdf",
                 "/usr/share/report", "/home/u/Code/app/", "/home/u/r.txt", "relative/x", ""].join("\n");
    assert.deepEqual(F.parse(out, "/home/u", "report", 0), [
        { path: "/home/u/Documents/report.pdf", name: "report.pdf", dir: "~/Documents" },
        { path: "/home/u/Code/app", name: "app", dir: "~/Code" },
        { path: "/home/u/r.txt", name: "r.txt", dir: "~" }
    ]);
});

test("parse: a term starting with '.' keeps hidden paths; max cuts; '@@none' → null", () => {
    assert.equal(F.parse("/home/u/.config/niri/config.kdl\n", "/home/u", ".config", 0).length, 1);
    assert.equal(F.parse("/home/u/a\n/home/u/b\n/home/u/c\n", "/home/u", "x", 2).length, 2);
    assert.equal(F.parse("@@none\n", "/home/u", "x", 0), null);
    assert.deepEqual(F.parse("", "/home/u", "x", 0), []);
});

test("argv: the term and home are arguments, never parsed by the shell; fd fallback really runs", { skip: !hasFd() && "fd is not installed (CI installs it)" }, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "fs-"));
    fs.mkdirSync(path.join(home, "Docs"));
    fs.writeFileSync(path.join(home, "Docs", "Bao cao $(touch pwned).txt"), "");
    const a = F.argv(home, "$(touch pwned)", 10);
    const env = Object.assign({}, process.env, { PATH: fdOnlyPath() });
    const out = execFileSync(a[0], a.slice(1), { cwd: home, env, encoding: "utf8" });
    assert.equal(fs.existsSync(path.join(home, "pwned")), false);
    assert.deepEqual(F.parse(out, home, "x", 0).map(r => r.name), ["Bao cao $(touch pwned).txt"]);
});

function hasFd() { try { execFileSync("sh", ["-c", "command -v fd"]); return true; } catch (e) { return false; } }
// a PATH with only sh, fd and what runs it at low priority (no plocate), so the test runs the fd
// branch on any machine
function fdOnlyPath() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fsbin-"));
    for (const c of ["sh", "fd", "nice", "timeout"]) fs.symlinkSync(execFileSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).trim(), path.join(dir, c));
    return dir;
}

test("nameRegex: the term matches the last part only, literally (regex characters escaped)", () => {
    const r = new RegExp(F.nameRegex("/home/someone", "a.b(1)"), "i");
    assert.ok(r.test("/home/someone/Docs/x a.b(1) y.txt"));
    assert.ok(r.test("/home/someone/A.B(1)"));
    assert.ok(!r.test("/home/someone/a.b(1)/inner.txt"));     // only in a folder name above it
    assert.ok(!r.test("/home/someone/aXb(1)"));               // "." is literal
    const h = new RegExp(F.nameRegex("/home/someone/", "someone"), "i");
    assert.ok(!h.test("/home/someone/Music/song.mp3"));       // the home path itself does not count
    assert.ok(!h.test("/opt/someone"));
});

// audit 7 R1/R5 (5.80): plocate's "-l" cut the list before hidden paths were dropped — ~/.cache alone
// could fill it and "@" said "no results"; fd never looked into hidden folders even for a term starting
// with "." (what the launcher says it does); plocate's index without the file (not updated yet) gave
// nothing at all; a search ran at full priority with no time cap
test("nameRegex: hidden paths left out by plocate itself unless the term starts with '.' (audit 7)", () => {
    const r = new RegExp(F.nameRegex("/home/u", "report"), "i");
    assert.ok(r.test("/home/u/Docs/report.pdf"));
    assert.ok(r.test("/home/u/report"));
    assert.ok(!r.test("/home/u/.cache/x/report.tmp"));
    assert.ok(!r.test("/home/u/Docs/.report.swp"));
    const h = new RegExp(F.nameRegex("/home/u", ".config"), "i");
    assert.ok(h.test("/home/u/.config"));
    assert.ok(h.test("/home/u/.local/share/x.config"));
});

function fakeBin(tools) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fsfake-"));
    for (const c of ["sh", "nice", "timeout", "ionice", "cat", "mktemp", "rm", "grep"]) { try { fs.symlinkSync(execFileSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).trim(), path.join(dir, c)); } catch (e) { /* not on this machine */ } }
    for (const [n, body] of Object.entries(tools)) fs.writeFileSync(path.join(dir, n), "#!/bin/sh\n" + body + "\n", { mode: 0o755 });
    return dir;
}

test("argv: plocate finding nothing falls back to fd; fd gets -H for a term starting with '.'; low priority, time cap (audit 7)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "fsh-")), db = path.join(home, "plocate.db");
    fs.writeFileSync(db, "");
    try {
        const run = (term, tools) => {
            const a = F.argv(home, term, 10, db);
            return execFileSync(a[0], a.slice(1), { env: { PATH: fakeBin(tools) }, encoding: "utf8" });
        };
        assert.equal(run("rep", { plocate: "true", fd: `echo "fd $*"` }).trim(), `fd -i -F -a --max-results 10 -- rep ${home}`);
        assert.equal(run("rep", { plocate: `echo ${home}/a/rep`, fd: "echo fd" }).trim(), `${home}/a/rep`);
        assert.equal(run(".hid", { fd: `echo "fd $*"` }).trim(), `fd -i -F -a -H --max-results 10 -- .hid ${home}`);
        const a = F.argv(home, "x", 10, db);
        assert.match(a[2], /nice -n 10/);
        assert.match(a[2], /timeout 10/);
        assert.equal(run("x", {}).trim(), "@@none");
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("FileSearch: a search still running is stopped when a newer term comes (audit 7)", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "services/FileSearch.qml"), "utf8");
    assert.match(src, /if \(proc\.running\) \{ pending = true; proc\.running = false; return; \}/);
});

// audit 8 R4#M1: plocate there, finding nothing, and no fd: "@@none" — the launcher said "plocate or fd
// is needed" instead of "no results"
test("argv: plocate ran and found nothing, no fd: no results, not 'no tool'", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "fsh-")), db = path.join(home, "plocate.db");
    fs.writeFileSync(db, "");
    try {
        const a = F.argv(home, "nosuch", 10, db);
        const out = execFileSync(a[0], a.slice(1), { env: { PATH: fakeBin({ plocate: "true" }) }, encoding: "utf8" });
        assert.deepEqual(F.parse(out, home, "nosuch", 0), []);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
// audit 8 R5#F3: stopping a search (a newer term) ended only the sh: the $(…) subshell, timeout and
// plocate / fd went on for up to 10 s, several at once while typing
test("argv: stopping the search stops plocate / fd with it", async () => {
    const { spawn } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "fsh-")), db = path.join(home, "plocate.db");
    fs.writeFileSync(db, "");
    const tag = "7.4" + process.pid;   // a sleep only this test runs
    const alive = () => { try { execFileSync("pgrep", ["-f", "sleep " + tag]); return true; } catch (e) { return false; } };
    try {
        for (const tools of [{ plocate: `exec sleep ${tag}` }, { fd: `exec sleep ${tag}` }]) {
            const a = F.argv(home, "x", 10, db);
            const p = spawn(a[0], a.slice(1), { env: { PATH: fakeBin(Object.assign({ sleep: 'exec /bin/sleep "$@"' }, tools)) } });
            await new Promise(r => setTimeout(r, 400));
            assert.ok(alive(), "started: " + Object.keys(tools));
            p.kill("SIGTERM");
            await new Promise(r => setTimeout(r, 400));
            assert.ok(!alive(), "still running after the stop: " + Object.keys(tools));
        }
    } finally { try { execFileSync("pkill", ["-f", "sleep " + tag]); } catch (e) { /* none */ } fs.rmSync(home, { recursive: true, force: true }); }
});

// 4.34.1 R5-F8 (measured 2026-12-15, a 527 MB plocate index): `plocate --regex` reads the whole index each keystroke,
// ~1.6 s and ~18 s of CPU across all cores; two plain patterns use the index (5 ms). plocate now gets the home folder
// and the term as patterns, and the name regex is applied to what it found.
test("argv: plocate searches with indexed patterns, the name regex runs on its output (R5-F8)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "fsh-")), db = path.join(home, "plocate.db");
    fs.writeFileSync(db, "");
    try {
        const a = F.argv(home, "rep", 10, db);
        assert.doesNotMatch(a[2], /--regex/);
        const args = path.join(home, "args");
        const found = [`${home}/docs/report.md`, `${home}/.cache/rep.bin`, `${home}/rep-dir/notes.txt`, `${home}/x/REPLY`].join("\\n");
        const out = execFileSync(a[0], a.slice(1), { env: { PATH: fakeBin({ plocate: `printf '%s\\n' "$*" > ${args}; printf '${found}\\n'` }) }, encoding: "utf8" });
        assert.equal(fs.readFileSync(args, "utf8").trim(), `-i -- ${home}/ rep`);
        assert.deepEqual(out.trim().split("\n"), [`${home}/docs/report.md`, `${home}/x/REPLY`]);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// audit 10 R1#14: edge cases
test("edge: missing home keeps absolute directories and filters hidden paths", () => {
    assert.deepEqual(F.parse(null), []);
    assert.deepEqual(F.parse("/.hidden\n/file\n/tmp/a"), [
        { path: "/file", name: "file", dir: "/" }, { path: "/tmp/a", name: "a", dir: "/tmp" }
    ]);
});

test("edge: omitted search arguments and negative limits use a single result", () => {
    assert.deepEqual(F.argv().slice(4, 7), ["", "", "1"]);
    assert.equal(F.argv("/home/u", "x", -5)[6], "1");
});
