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

test("argv: the term and home are arguments, never parsed by the shell; fd fallback really runs", { skip: !hasFd() }, () => {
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
// a PATH with only sh and fd (no plocate), so the test runs the fd branch on any machine
function fdOnlyPath() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fsbin-"));
    for (const c of ["sh", "fd"]) fs.symlinkSync(execFileSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).trim(), path.join(dir, c));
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
