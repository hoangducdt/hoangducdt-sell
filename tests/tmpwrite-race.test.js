// Two writers at once (two shells, a reload while the last write runs) must not share a temp file:
// a fixed "<file>.tmp" let one writer's mv take the other's half-written text, or fail (5.66, as 5.64).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const U = require("../lib/usage.js");
const I = require("../lib/ics.js");

function run(argv, input, env) {
    return new Promise(res => {
        const p = spawn(argv[0], argv.slice(1), { env: Object.assign({}, process.env, env || {}) });
        let err = "";
        p.stderr.on("data", d => err += d);
        p.on("close", code => res({ code, err }));
        if (input !== undefined) p.stdin.end(input); else p.stdin.end();
    });
}
const big = c => c.repeat(400000) + "\n";
const small = c => c.repeat(100000) + "\n";   // (one argv string: < 128 KiB)

test("usage writeArgv: concurrent writes each land whole", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-race-")), f = path.join(dir, "usage.json");
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(U.writeArgv(f), big("a")), run(U.writeArgv(f), big("b"))]);
        assert.equal(a.code, 0, a.err); assert.equal(b.code, 0, b.err);
        const t = fs.readFileSync(f, "utf8");
        assert.ok(t === big("a") || t === big("b"), "mixed / truncated file");
    }
    assert.deepEqual(fs.readdirSync(dir), ["usage.json"]);   // no temp left behind
    fs.rmSync(dir, { recursive: true });
});

test("ics writeArgv: concurrent writes each land whole", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-race-"));
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(I.writeArgv(dir, "ev1", small("a"))), run(I.writeArgv(dir, "ev1", small("b")))]);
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
    const sh = path.join(__dirname, "..", "scripts", "autostart.sh");
    for (let i = 0; i < 8; i++) {
        const [a, b] = await Promise.all([run(["bash", sh, "set", "x.desktop", "0"], undefined, { XDG_CONFIG_HOME: home }),
                                          run(["bash", sh, "set", "x.desktop", "1"], undefined, { XDG_CONFIG_HOME: home })]);
        assert.equal(a.code, 0, a.err); assert.equal(b.code, 0, b.err);
        const t = fs.readFileSync(path.join(ud, "x.desktop"), "utf8");
        assert.ok(t.includes("[Desktop Action a]\nName=A\n") && t.includes("c".repeat(300000)), "truncated entry");
    }
    assert.deepEqual(fs.readdirSync(ud), ["x.desktop"]);
    fs.rmSync(home, { recursive: true });
});
