const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const script = path.join(__dirname, "..", "dev", "headless.sh");
const real = { PATH: process.env.PATH, NIRI_SOCKET: "/real/niri", WAYLAND_DISPLAY: "wayland-1", DISPLAY: ":0" };
const inside = (fill, run) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "headless-env-"));
    fill(d);
    const r = spawnSync("bash", run, { env: { ...real, SELL_HEADLESS: d }, encoding: "utf8" });
    fs.rmSync(d, { recursive: true, force: true });
    return r;
};

test("a script that loads the separate session stops there when that session is not up", () => {
    const run = ["-c", 'eval "$("$1" env)"; echo reached', "x", script];
    for (const fill of [() => {}, d => { fs.writeFileSync(path.join(d, "env"), "export A=1\n"); fs.writeFileSync(path.join(d, "pid"), "999999999"); }]) {
        const r = inside(fill, run);
        assert.equal(r.stdout, "");
        assert.equal(r.status, 1);
    }
});

test("closing a window refuses any session but the separate one", () => {
    const r = inside(d => fs.writeFileSync(path.join(d, "env"), "export NIRI_SOCKET=/real/niri\n"), [script, "close", "x"]);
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
