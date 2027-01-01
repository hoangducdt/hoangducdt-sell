const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const script = path.join(__dirname, "..", "dev", "headless.sh");
const real = { PATH: process.env.PATH, NIRI_SOCKET: "/real/niri", WAYLAND_DISPLAY: "wayland-1", DISPLAY: ":0" };
const loads = flag => ["-c", `eval "$("$TOOL" ${flag})"; printf "reached|%s|%s|%s" "$DISPLAY" "$XDG_CONFIG_HOME" "$NIRI_SOCKET"`];
const inside = (fill, run) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "headless-env-"));
    fill(d);
    const r = spawnSync("bash", run, { env: { ...real, TOOL: script, SELL_HEADLESS: d }, encoding: "utf8" });
    fs.rmSync(d, { recursive: true, force: true });
    return r;
};

test("a script that loads the separate session stops there when that session is not up", () => {
    for (const fill of [() => {}, d => { fs.writeFileSync(path.join(d, "env"), "export A=1\n"); fs.writeFileSync(path.join(d, "pid"), "999999999"); },
        d => { fs.writeFileSync(path.join(d, "env"), "export NIRI_SOCKET=/real/niri\n"); fs.writeFileSync(path.join(d, "pid"), String(process.pid)); }]) {
        const r = inside(fill, loads("env"));
        assert.equal(r.stdout, "");
        assert.equal(r.status, 1);
    }
});

test("closing a window refuses any session but the separate one", () => {
    const r = inside(d => fs.writeFileSync(path.join(d, "env"), "export NIRI_SOCKET=/real/niri\n"), ["-c", 'bash "$TOOL" close x']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /nothing closed/);
});

test("no test script closes whatever window happens to be focused", () => {
    for (const dir of ["scripts", "dev"]) for (const f of fs.readdirSync(path.join(__dirname, "..", dir))) {
        if (!f.endsWith(".sh")) continue;
        for (const l of fs.readFileSync(path.join(__dirname, "..", dir, f), "utf8").split("\n"))
            if (/msg action close-window/.test(l)) assert.match(l, /--id/, f + ": " + l);
    }
});

test("the nested session's environment stops a script when it is not up, and never keeps the real screen or settings", () => {
    const nested = path.join(__dirname, "..", "scripts", "dev-nested.sh");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "nested-env-")), D = path.join(rt, "d");
    const env = { ...real, TOOL: nested, HOME: "/real/home", XDG_RUNTIME_DIR: rt, SELL_NESTED_DIR: D };
    const run = () => spawnSync("bash", loads("--env"), { env, encoding: "utf8" });
    try {
        let r = run();
        assert.equal(r.stdout, "");
        assert.equal(r.status, 1);
        const R = /XDG_RUNTIME_DIR=(\S+)/.exec(spawnSync("bash", [nested, "--env"], { env, encoding: "utf8" }).stdout)[1];
        fs.mkdirSync(R); fs.writeFileSync(path.join(R, "niri.x.sock"), "");
        fs.mkdirSync(D); fs.writeFileSync(path.join(D, "display"), R + "/wayland-1\n");
        r = run();
        assert.equal(r.stdout, `reached||${D}/config|${R}/niri.x.sock`);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("loading the nested environment twice keeps the same folder", () => {
    const nested = path.join(__dirname, "..", "scripts", "dev-nested.sh");
    const dir = cache => /SELL_NESTED=(\S+)/.exec(spawnSync("bash", [nested, "--env"], { env: { ...real, HOME: "/h", XDG_RUNTIME_DIR: "/run/user/9", XDG_CACHE_HOME: cache }, encoding: "utf8" }).stdout)[1];
    assert.equal(dir("/h/.cache"), "/h/.cache/hoangducdt-nested");
    assert.equal(dir("/h/.cache/hoangducdt-nested/cache"), "/h/.cache/hoangducdt-nested");
});

test("the separate session writes an empty DISPLAY, so X11 programs have no way to the real screen", () => {
    assert.match(fs.readFileSync(script, "utf8"), /printf 'export DISPLAY= SELL_REPO=/);
});

test("stop also ends programs of the separate session that went to the background, and no others", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "headless-stop-"));
    const { spawn } = require("child_process");
    const mine = spawn("sleep", ["60"], { detached: true, env: { PATH: process.env.PATH, HOME: path.join(d, "home") }, stdio: "ignore" });
    const other = spawn("sleep", ["60"], { detached: true, env: { PATH: process.env.PATH, HOME: path.join(d, "home2") }, stdio: "ignore" });
    try {
        fs.writeFileSync(path.join(d, "pid"), "999999999");
        const r = spawnSync("bash", [script, "stop"], { env: { ...real, SELL_HEADLESS: d }, encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.existsSync(d));
        const state = p => { try { return fs.readFileSync(`/proc/${p}/stat`, "utf8").split(" ")[2]; } catch { return "gone"; } };
        assert.match(state(mine.pid), /gone|Z/);
        assert.equal(state(other.pid), "S");
    } finally { for (const p of [mine, other]) try { process.kill(p.pid); } catch { } fs.rmSync(d, { recursive: true, force: true }); }
});

test("the nested tool run from inside its own environment takes its settings from the user's folder, not from its own copy", () => {
    const s = fs.readFileSync(path.join(__dirname, "..", "scripts", "dev-nested.sh"), "utf8");
    for (const [v, d] of [["CONFIG", "config"], ["STATE", "state"], ["CACHE", "cache"]])
        assert.ok(s.includes(`[ "\${XDG_${v}_HOME:-}" != "$D/${d}" ] || unset XDG_${v}_HOME`), v);
});

test("the environment is read once and checked as read, so a session removed meanwhile cannot hand back nothing", () => {
    const s = fs.readFileSync(script, "utf8"), part = s.slice(s.indexOf("\nenv)"), s.indexOf("\nclose)"));
    assert.equal((part.match(/\$base\/env/g) || []).length, 1);
});
