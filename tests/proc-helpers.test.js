// lib/proc.js shared shell helpers (audit 4 R1#L6, 4.20.2): the `command -v` loop and the parser of
// `niri msg --json focused-output`, each in one place.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const P = require("../lib/proc.js");

test("haveArgv / present: the installed ones only, names passed as they are, exit 0", () => {
    const a = P.haveArgv(["sh", "hoangducdt-no-such-x", "ls", "-x", "a b"]);
    const out = execFileSync(a[0], a.slice(1), { encoding: "utf8" });
    assert.deepEqual(P.present(out), { sh: true, ls: true });
    assert.deepEqual(P.present(""), {});
});

test("FOCUSED_OUTPUT_SH: the name, or nothing when niri fails or answers null", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-fo-"));
    try {
        const niri = path.join(d, "niri");
        const run = body => { fs.writeFileSync(niri, "#!/bin/sh\n" + body + "\n", { mode: 0o755 });
            return execFileSync("sh", ["-c", "o=$(" + P.FOCUSED_OUTPUT_SH + "); printf '[%s]' \"$o\""], { encoding: "utf8", env: { ...process.env, PATH: d + ":" + process.env.PATH } }); };
        assert.equal(run(`echo '{"name": "DP-1", "make": "x"}'`), "[DP-1]");
        assert.equal(run("echo null"), "[]");
        assert.equal(run("exit 1"), "[]");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("no other copy of them in the QML", () => {
    const { execSync } = require("child_process");
    const root = path.join(__dirname, "..");
    let hits = "";
    try { hits = execSync("git grep -nE 'focused-output|for c( in [^;]*)?; do command -v' -- '*.qml'", { cwd: root, encoding: "utf8" }).trim(); } catch (e) { if (e.status !== 1) throw e; }
    assert.equal(hits.split("\n").filter(l => l && !/FOCUSED_OUTPUT_SH|haveArgv/.test(l)).join("\n"), "");
});
