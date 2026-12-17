// Two writers at once (two shells, a reload while the last write runs) must not share a temp file:
// a fixed "<file>.tmp" let one writer's mv take the other's half-written text, or fail (5.66, as 5.64).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const I = require("../lib/ics.js");

// Each writer runs in the test's own folder (cwd) on relative names: the command never carries an
// absolute path from the environment (CodeQL js/shell-command-injection-from-environment).
function run(argv, cwd, input, env) {
    return new Promise(res => {
        const p = spawn(argv[0], argv.slice(1), { cwd, env: Object.assign({}, process.env, env || {}) });
        let err = "";
        p.stderr.on("data", d => err += d);
        p.on("close", code => res({ code, err }));
        if (input !== undefined) p.stdin.end(input); else p.stdin.end();
    });
}
const big = c => c.repeat(400000) + "\n";
const small = c => c.repeat(100000) + "\n";   // (one argv string: < 128 KiB)

test("Proc.atomicWriteArgv (usage, clipboard): concurrent writes each land whole", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-race-")), f = path.join(dir, "usage.json");
    const argv = require("../lib/proc.js").atomicWriteArgv("usage.json");
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(argv, dir, big("a")), run(argv, dir, big("b"))]);
        assert.equal(a.code, 0, a.err); assert.equal(b.code, 0, b.err);
        const t = fs.readFileSync(f, "utf8");
        assert.ok(t === big("a") || t === big("b"), "mixed / truncated file");
    }
    assert.deepEqual(fs.readdirSync(dir), ["usage.json"]);   // no temp left behind
    fs.rmSync(dir, { recursive: true });
});

test("ics writeArgv: concurrent writes each land whole", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-race-"));
    // (writeArgv takes only an absolute folder: the same command, its folder argument made "." = cwd)
    const icsHere = c => { const a = I.writeArgv("/calendars", "ev1", small(c)); assert.equal(a[4], "/calendars"); a[4] = "."; return a; };
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(icsHere("a"), dir), run(icsHere("b"), dir)]);
        assert.equal(a.code, 0, a.err); assert.equal(b.code, 0, b.err);
        const t = fs.readFileSync(path.join(dir, "ev1.ics"), "utf8");
        assert.ok(t === small("a") || t === small("b"), "mixed / truncated file");
    }
    assert.deepEqual(fs.readdirSync(dir), ["ev1.ics"]);
    fs.rmSync(dir, { recursive: true });
});

test("autostart.sh set: concurrent toggles leave a whole entry", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-race-")), ud = path.join(home, "autostart");
    fs.mkdirSync(ud);
    const body = "[Desktop Entry]\nName=X\nExec=x\n" + "Comment=" + "c".repeat(300000) + "\n[Desktop Action a]\nName=A\n";
    fs.writeFileSync(path.join(ud, "x.desktop"), body);
    const repo = path.join(__dirname, "..");   // (cwd: the script by its relative name)
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(["bash", "scripts/autostart.sh", "set", "x.desktop", "0"], repo, undefined, { XDG_CONFIG_HOME: home }),
                                          run(["bash", "scripts/autostart.sh", "set", "x.desktop", "1"], repo, undefined, { XDG_CONFIG_HOME: home })]);
        assert.equal(a.code, 0, a.err); assert.equal(b.code, 0, b.err);
        const t = fs.readFileSync(path.join(ud, "x.desktop"), "utf8");
        assert.ok(t.includes("[Desktop Action a]\nName=A\n") && t.includes("c".repeat(300000)), "truncated entry");
    }
    assert.deepEqual(fs.readdirSync(ud), ["x.desktop"]);
    fs.rmSync(home, { recursive: true });
});

// audit 10 R1#13: the shared write — a folder it cannot make / a write that fails leaves no temp file
test("Proc.atomicWriteArgv: a failed write exits 1 and leaves nothing behind", () => {
    const P = require("../lib/proc.js"), { spawnSync } = require("node:child_process");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-aw-"));
    try {
        fs.writeFileSync(path.join(dir, "file"), "");
        let a = P.atomicWriteArgv(path.join(dir, "file/sub/x.json"));
        assert.equal(spawnSync(a[0], a.slice(1), { input: "x" }).status, 1);
        fs.mkdirSync(path.join(dir, "ro")); fs.writeFileSync(path.join(dir, "ro/x.json"), "old");
        fs.chmodSync(path.join(dir, "ro"), 0o500);
        a = P.atomicWriteArgv(path.join(dir, "ro/x.json"));
        if (process.getuid() !== 0) {
            assert.equal(spawnSync(a[0], a.slice(1), { input: "new" }).status, 1);
            assert.deepEqual(fs.readdirSync(path.join(dir, "ro")), ["x.json"]);
            assert.equal(fs.readFileSync(path.join(dir, "ro/x.json"), "utf8"), "old");
        }
    } finally { try { fs.chmodSync(path.join(dir, "ro"), 0o700); } catch { /* none */ } fs.rmSync(dir, { recursive: true, force: true }); }
});
