const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const big = (dir, mib) => fs.writeFileSync(path.join(dir, "big.bin"), Buffer.alloc(mib * 1048576, 1));

test("plymouth-video: a build dir over the limit stops while it is copied, whatever the files are called (F4)", t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ply-max-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const themes = path.join(tmp, "themes"), stage = path.join(tmp, "s", "hoangducdt-video");
    fs.mkdirSync(stage, { recursive: true });
    fs.writeFileSync(path.join(stage, "hoangducdt-video.script"), "x"); fs.writeFileSync(path.join(stage, "frame-0.png"), "p");
    big(stage, 2);
    const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8",
        env: { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_MAX_BYTES: "10", PLYMOUTH_COPY_SLACK: "1048576", PLYMOUTH_BOOT_DIR: path.join(tmp, "boot"), PLYMOUTH_SET_DEFAULT: "true" } });
    assert.equal(r.status, 12, r.stderr);
    assert.match(r.stderr, /too large/);
    assert.ok(!fs.existsSync(path.join(themes, ".hoangducdt-video.src")));
});

test("login-ctl: a stage over the limit stops while it is copied and leaves no login.new (F4)", t => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-login-max-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const R = path.join(d, "root"), s = path.join(d, "stage");
    fs.mkdirSync(path.join(R, "usr/lib/hoangducdt"), { recursive: true });
    fs.mkdirSync(s);
    big(s, 3);
    const r = spawnSync("bash", [path.join(root, "scripts/login-ctl.sh"), "install", s], { encoding: "utf8",
        env: { ...process.env, PKEXEC_UID: "", SUDO_UID: "", SELL_LOGIN_ROOT: R, SELL_TEST_EUID: "1000", SELL_LOGIN_MAX_BYTES: "1048576" } });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /too large/);
    assert.ok(!fs.existsSync(path.join(R, "usr/lib/hoangducdt/login.new")));
});

test("copy_as_caller: a cut that lands right on a file's header is still too large, never a short install that says ok", t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-copy-edge-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const themes = path.join(tmp, "themes"), stage = path.join(tmp, "b", "hoangducdt-video");
    fs.mkdirSync(themes);
    fs.mkdirSync(stage, { recursive: true });
    fs.writeFileSync(path.join(stage, "hoangducdt-video.script"), "//\n");
    for (let i = 0; i < 6; i++) fs.writeFileSync(path.join(stage, `frame-${i}.png`), "x".repeat(600));
    const tar = spawnSync("bash", ["-c", 'cd -- "$1" && find . -mindepth 1 \\( -type f -o -type d \\) -printf "%P\\0" | tar --null --no-recursion -T - -cf -', "x", stage], { maxBuffer: 1 << 28 }).stdout;
    let at = 0, last = 0;
    while (at + 512 <= tar.length && tar[at] !== 0) {
        if (/^frame/.test(tar.subarray(at, at + 100).toString().replace(/\0.*$/s, ""))) last = at;
        const size = parseInt(tar.subarray(at + 124, at + 136).toString().replace(/\0.*$/s, "").trim() || "0", 8);
        at += 512 + Math.ceil(size / 512) * 512;
    }
    const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8",
        env: { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: "true", PLYMOUTH_BOOT_DIR: path.join(tmp, "boot"), PLYMOUTH_MAX_BYTES: String(last), PLYMOUTH_COPY_SLACK: "0" } });
    assert.notEqual(r.status, 0, "installed with a short copy");
    assert.match(r.stderr, /too large/);
    assert.deepEqual(fs.readdirSync(themes), []);
});
