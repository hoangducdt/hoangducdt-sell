const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const SCRIPT = path.join(__dirname, "..", "scripts", "niri-cfg-write.sh");
const md5 = s => require("crypto").createHash("md5").update(s).digest("hex");

// an isolated niri config + a fake `niri` that logs each validate
function setup() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ncw-"));
    fs.mkdirSync(path.join(d, "cfg/niri/cfg"), { recursive: true });
    fs.mkdirSync(path.join(d, "bin"));
    fs.writeFileSync(path.join(d, "cfg/niri/config.kdl"), 'include "cfg/input.kdl"\n');
    fs.writeFileSync(path.join(d, "cfg/niri/cfg/input.kdl"), "input { }\n");
    fs.writeFileSync(path.join(d, "bin/niri"), `#!/bin/sh\necho validate >> "${d}/niri.log"\nexit 0\n`, { mode: 0o755 });
    const env = Object.assign({}, process.env, { XDG_CONFIG_HOME: path.join(d, "cfg"), XDG_STATE_HOME: path.join(d, "state"),
                                                 PATH: path.join(d, "bin") + ":" + process.env.PATH });
    const run = (args, input, extra) => cp.spawnSync("bash", [SCRIPT, path.join(d, "cfg/niri/cfg/input.kdl")].concat(args),
                                                     { input, env: Object.assign({}, env, extra || {}), encoding: "utf8" });
    return { d, run, file: path.join(d, "cfg/niri/cfg/input.kdl") };
}

test("--expect: written only when the file is still what the writer read (4.7.2)", () => {
    const { d, run, file } = setup();
    try {
        let r = run(["--expect", md5("something else\n")], "input { touchpad { tap; } }\n");
        assert.equal(r.status, 3, r.stderr);
        assert.equal(fs.readFileSync(file, "utf8"), "input { }\n");
        r = run(["--expect", md5("input { }\n")], "input { touchpad { tap; } }\n");
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(file, "utf8"), "input { touchpad { tap; } }\n");
        r = run([], "input { }\n");                       // without --expect: as before
        assert.equal(r.status, 0, r.stderr);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("the lock is taken before the copy is validated (another writer can't slip in between)", () => {
    const { d, run } = setup();
    try {
        const bdir = path.join(d, "state/hoangducdt/niri-backups");
        fs.mkdirSync(bdir, { recursive: true });
        const holder = cp.spawn("flock", [path.join(bdir, ".lock"), "sleep", "3"]);
        cp.spawnSync("sleep", ["0.3"]);
        const r = run([], "input { }\n", { NIRI_CFG_LOCK_WAIT: "1" });
        holder.kill();
        assert.equal(r.status, 4, r.stderr);
        assert.equal(fs.existsSync(path.join(d, "niri.log")), false);   // validate never ran
    } finally { fs.rmSync(d, { recursive: true }); }
});

// 4.7 LOW (R1#8): edits dropped after a rejected / failed write still end with jobDone
test("NiriCfg / AppCfg (CfgStore): dropping the queue emits jobDone for every dropped edit", () => {
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../components/CfgStore.qml"), "utf8");
    assert.doesNotMatch(qml, /store\.queue = \[\];/, "the queue is only emptied through dropQueue()");
    assert.match(qml, /function dropQueue\(\)[^}]*jobDone\(/);
});

test("a broken symlink elsewhere in the niri dir doesn't block writes; validate still runs (audit 3 R1#4)", () => {
    const { d, run, file } = setup();
    try {
        fs.symlinkSync("/nonexistent/old.kdl", path.join(d, "cfg/niri/old.kdl"));
        const r = run([], "input { touchpad { tap; } }\n");
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(file, "utf8"), "input { touchpad { tap; } }\n");
        assert.ok(fs.existsSync(path.join(d, "niri.log")), "validated");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("a write that fails half-way puts the file back from the backup, exit ≠ 0 (audit 3 R1#9)", () => {
    const { d, run, file } = setup();
    try {
        // a `cat` that writes half the file then fails (disk full / killed mid-write)
        fs.writeFileSync(path.join(d, "bin/cat"), '#!/bin/sh\nif [ $# -gt 0 ]; then head -c 5 "$1"; exit 1; fi\nexec /usr/bin/cat\n', { mode: 0o755 });
        const r = run([], "input { touchpad { tap; } }\n");
        assert.notEqual(r.status, 0);
        assert.equal(fs.readFileSync(file, "utf8"), "input { }\n");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("writer queue (NiriCfg + AppCfg share components/CfgStore.qml): exit 3 → read again + the same edit once more; a second 3 → failed (audit 3 R1#6)", () => {
    const Q = require("../lib/cfgqueue.js");
    assert.equal(Q.onExit(3, false), "retry");
    assert.equal(Q.onExit(3, true), "failed");
    assert.equal(Q.onExit(0, false), "saved");
    assert.equal(Q.onExit(2, false), "failed");
    assert.deepEqual(Q.apply({ fn: t => t + "x" }, "a"), { text: "ax" });
    assert.deepEqual(Q.apply({ fn: t => t }, "a"), { skip: true });
    assert.match(Q.apply({ fn: () => { throw new Error("bad"); } }, "a").error, /bad/);
    for (const f of ["services/NiriCfg.qml", "services/AppCfg.qml"]) {
        const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
        assert.match(src, /CfgStore \{/, f + " uses the shared store");
        assert.doesNotMatch(src, /Process \{/, f + ": no writer of its own");
    }
});

test("sell-binds.kdl: written through the writer (backup), 0644, no temp file left in the niri dir; an invalid fragment keeps the old one (audit 3 R1#7)", () => {
    const { d } = setup();
    try {
        const dir = path.join(d, "cfg/niri"), f = path.join(dir, "sell-binds.kdl");
        fs.writeFileSync(path.join(dir, "config.kdl"), 'include "cfg/input.kdl"\ninclude "sell-binds.kdl"\n');
        fs.writeFileSync(f, "binds { }\n", { mode: 0o600 });
        fs.writeFileSync(path.join(dir, ".sell-binds.OLD123.kdl"), "");            // left by a killed write
        // a niri that rejects a file holding "BAD"
        fs.writeFileSync(path.join(d, "bin/niri"), `#!/bin/sh\nwhile [ $# -gt 1 ]; do shift; done; ! grep -q BAD "$1" 2>/dev/null\n`, { mode: 0o755 });
        const env = Object.assign({}, process.env, { XDG_CONFIG_HOME: path.join(d, "cfg"), XDG_STATE_HOME: path.join(d, "state"), PATH: path.join(d, "bin") + ":" + process.env.PATH });
        const w = input => cp.spawnSync("bash", [path.join(__dirname, "../scripts/niri-binds-write.sh"), dir], { input, env, encoding: "utf8" });
        let r = w("binds { Mod+X { spawn \"x\"; } }\n");
        assert.equal(r.status, 0, r.stderr);
        const fileOf = p => { const fd = fs.openSync(p, "r"); try { return { text: fs.readFileSync(fd, "utf8"), mode: fs.fstatSync(fd).mode & 0o777 }; } finally { fs.closeSync(fd); } };
        let got = fileOf(f);
        assert.match(got.text, /Mod\+X/);
        assert.equal(got.mode, 0o644);
        assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith(".sell-binds")), []);
        assert.ok(fs.readdirSync(path.join(d, "state/hoangducdt/niri-backups")).some(n => n.startsWith("sell-binds.kdl-")));
        fs.writeFileSync(path.join(dir, ".sell-binds.X.kdl"), ""); fs.chmodSync(f, 0o600);
        assert.equal(cp.spawnSync("bash", [path.join(__dirname, "../scripts/niri-binds-write.sh"), dir, "--tidy"], { env, encoding: "utf8" }).status, 0);
        assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith(".sell-binds")), []);
        assert.equal(fileOf(f).mode, 0o644);
        r = w("BAD\n");
        assert.equal(r.status, 1);
        assert.match(fileOf(f).text, /Mod\+X/);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("NiriConf writes sell-binds.kdl only through niri-binds-write.sh (no temp file in the niri dir) (audit 3 R1#7)", () => {
    const q = fs.readFileSync(path.join(__dirname, "../services/NiriConf.qml"), "utf8");
    assert.match(q, /scripts\/niri-binds-write\.sh", root\.dir\]/);
    assert.doesNotMatch(q, /mktemp "\$1\/\.sell-binds/);
});
