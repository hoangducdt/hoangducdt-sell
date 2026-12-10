const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");

// audit 3 R2#1/R2#2: the root helpers (sddm-install.sh install, plymouth-video.sh install) copied the
// user's folder AS ROOT — swapping a subfolder/frame for a symlink mid-copy made root read any file and
// install it world-readable. Now the folder is read with the caller's uid (setpriv … tar -c) and root
// only unpacks the stream. Here: SELL_TEST_EUID=0 pretends to be root, a fake `setpriv` on PATH logs
// its arguments and runs the command (no real uid change without root).
function fakeRoot(tmp) {
    const bin = path.join(tmp, "bin"), log = path.join(tmp, "setpriv.log");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "setpriv"), `#!/bin/sh\necho "$@" >> '${log}'\nwhile [ "$1" != "--" ]; do shift; done; shift\nexec "$@"\n`, { mode: 0o755 });
    return { env: { PATH: bin + ":" + process.env.PATH, SELL_TEST_EUID: "0", PKEXEC_UID: "4321" }, log };
}

test("sddm-install.sh install (as root): the stage is read as the caller (setpriv --reuid), not as root", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rc-sddm-"));
    const themes = path.join(tmp, "themes"), conf = path.join(tmp, "conf.d"), stage = path.join(tmp, "stage", "hoangducdt");
    fs.mkdirSync(themes); fs.mkdirSync(conf);
    const f = fakeRoot(tmp);
    const env = { ...process.env, ...f.env, SDDM_THEMES_DIR: themes, SDDM_CONF_DIR: conf };
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), ...a], { encoding: "utf8", env });
    try {
        assert.equal(run("stage", stage, "[General]\n", "", "").status, 0);
        fs.mkdirSync(path.join(stage, "sub")); fs.writeFileSync(path.join(stage, "sub", "a.txt"), "A");
        const r = run("install", stage, "0");
        assert.equal(r.status, 0, r.stderr);
        const log = fs.existsSync(f.log) ? fs.readFileSync(f.log, "utf8") : "";
        assert.match(log, /--reuid=4321 .*-- bash -c .*tar --null --no-recursion -T - -cf - archive .*hoangducdt$/m, "tar -c runs under setpriv with the caller's uid");
        assert.equal(fs.readFileSync(path.join(themes, "hoangducdt", "sub", "a.txt"), "utf8"), "A");
        assert.ok(fs.existsSync(path.join(themes, "hoangducdt", "Main.qml")));
        // a link in the stream (what a mid-copy swap leaves) is still refused on the root-owned copy
        fs.symlinkSync("/etc", path.join(stage, "sub", "l"));
        assert.notEqual(run("install", stage, "0").status, 0);
        assert.ok(!fs.existsSync(path.join(themes, ".hoangducdt.new")));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("plymouth-video.sh install (as root): the build dir is read as the caller; only regular frames + script land", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rc-ply-"));
    const stage = path.join(tmp, "s", "hoangducdt-video"), themes = path.join(tmp, "themes"), boot = path.join(tmp, "boot");
    fs.mkdirSync(stage, { recursive: true }); fs.mkdirSync(boot);
    for (const n of ["frame-0.png", "frame-1.png", "prompt-bg.png"]) fs.writeFileSync(path.join(stage, n), "PNG" + n);
    fs.writeFileSync(path.join(stage, "hoangducdt-video.script"), "// script\n");
    fs.writeFileSync(path.join(tmp, "secret"), "SECRET");
    fs.symlinkSync(path.join(tmp, "secret"), path.join(stage, "frame-2.png"));   // a frame swapped for a link
    const f = fakeRoot(tmp);
    const env = { ...process.env, ...f.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: "true", PLYMOUTH_BOOT_DIR: boot };
    try {
        const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8", env });
        assert.equal(r.status, 0, r.stderr);
        const log = fs.existsSync(f.log) ? fs.readFileSync(f.log, "utf8") : "";
        assert.match(log, /--reuid=4321 .*-- bash -c .*tar --null --no-recursion -T - -cf - archive .*hoangducdt-video$/m);
        const inst = path.join(themes, "hoangducdt-video");
        assert.equal(fs.readFileSync(path.join(inst, "frame-1.png"), "utf8"), "PNGframe-1.png");
        assert.ok(!fs.existsSync(path.join(inst, "frame-2.png")), "a link is never installed (nor what it points at)");
        assert.ok(!fs.readdirSync(inst).some(n => n.startsWith(".")), "the unpacked copy is cleaned up");
        assert.ok(!fs.existsSync(path.join(themes, ".hoangducdt-video.src")));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("copy as the caller fails mid-way (tar: file changed as we read it): nothing half-copied is left in the themes folder", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rc-fail-"));
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin);
    // the stream gets out, then tar reports an error (what a swap during the read does)
    fs.writeFileSync(path.join(bin, "setpriv"), `#!/bin/sh\nwhile [ "$1" != "--" ]; do shift; done; shift\n"$@"; exit 1\n`, { mode: 0o755 });
    const base = { ...process.env, PATH: bin + ":" + process.env.PATH, SELL_TEST_EUID: "0", PKEXEC_UID: "4321" };
    try {
        const sthemes = path.join(tmp, "sthemes"), stage = path.join(tmp, "stage", "hoangducdt");
        fs.mkdirSync(sthemes);
        const senv = { ...base, SDDM_THEMES_DIR: sthemes, SDDM_CONF_DIR: path.join(tmp, "conf.d") };
        assert.equal(spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "stage", stage, "[General]\n", "", ""], { encoding: "utf8", env: senv }).status, 0);
        let r = spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "install", stage, "0"], { encoding: "utf8", env: senv });
        assert.notEqual(r.status, 0);
        assert.deepEqual(fs.readdirSync(sthemes), [], "sddm: " + fs.readdirSync(sthemes).join(","));

        const pthemes = path.join(tmp, "pthemes"), build = path.join(tmp, "b", "hoangducdt-video");
        fs.mkdirSync(build, { recursive: true }); fs.mkdirSync(pthemes);
        fs.writeFileSync(path.join(build, "frame-0.png"), "PNG"); fs.writeFileSync(path.join(build, "hoangducdt-video.script"), "//\n");
        r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", build], { encoding: "utf8", env: { ...base, PLYMOUTH_THEMES_DIR: pthemes, PLYMOUTH_SET_DEFAULT: "true", PLYMOUTH_BOOT_DIR: path.join(tmp, "boot") } });
        assert.notEqual(r.status, 0);
        assert.deepEqual(fs.readdirSync(pthemes), [], "plymouth: " + fs.readdirSync(pthemes).join(","));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// audit 5 R2#1: the stream's file TYPES are whatever tar -c saw, and a FUSE mount can show `find` a
// regular file and `tar` a block device — so root unpacked a device node (world-readable, umask 022)
// before any check. Now root unpacks into a folder only root can enter (0700), refuses anything but
// files and folders there, and only then exposes the copy. Here the "caller" sends a crafted stream
// with a FIFO (what a non-root test can make), and logs the unpack folder's mode while it sends.
function craftedStream(tmp, probe, files) {
    const src = path.join(tmp, "crafted"); fs.mkdirSync(src);
    for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(src, n), body);
    assert.equal(spawnSync("mkfifo", [path.join(src, "evil")]).status, 0);
    const stream = path.join(tmp, "stream.tar");
    assert.equal(spawnSync("tar", ["-C", src, "-cf", stream, "."]).status, 0);
    const bin = path.join(tmp, "bin"), log = path.join(tmp, "mode.log");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "setpriv"), `#!/bin/sh\nstat -c %a '${probe}' >> '${log}'\ncat '${stream}'\n`, { mode: 0o755 });
    return { env: { PATH: bin + ":" + process.env.PATH, SELL_TEST_EUID: "0", PKEXEC_UID: "4321" }, log };
}

test("sddm-install.sh install: a special file in the caller's stream is refused, unpacked where only root can enter (audit 5 R2#1)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rc-fifo-"));
    const themes = path.join(tmp, "themes"), conf = path.join(tmp, "conf.d"), stage = path.join(tmp, "stage", "hoangducdt");
    fs.mkdirSync(themes); fs.mkdirSync(conf);
    try {
        const env0 = { ...process.env, SDDM_THEMES_DIR: themes, SDDM_CONF_DIR: conf };
        assert.equal(spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "stage", stage, "[General]\n", "", ""], { env: env0 }).status, 0);
        const files = Object.fromEntries(["Main.qml", "metadata.desktop", "theme.conf.user"].filter(n => fs.existsSync(path.join(stage, n))).map(n => [n, fs.readFileSync(path.join(stage, n))]));
        const f = craftedStream(tmp, path.join(themes, ".hoangducdt.new"), files);
        const r = spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "install", stage, "0"], { encoding: "utf8", env: { ...env0, ...f.env } });
        assert.notEqual(r.status, 0, "a FIFO in the stream is refused");
        assert.equal(fs.readFileSync(f.log, "utf8").trim(), "700", "unpacked into a folder only root can enter");
        assert.deepEqual(fs.readdirSync(themes), [], "nothing left behind");
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("plymouth-video.sh install: a special file in the caller's stream is refused, unpacked where only root can enter (audit 5 R2#1)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rc-pfifo-"));
    const stage = path.join(tmp, "s", "hoangducdt-video"), themes = path.join(tmp, "themes"), boot = path.join(tmp, "boot");
    fs.mkdirSync(stage, { recursive: true }); fs.mkdirSync(themes); fs.mkdirSync(boot);
    const files = { "frame-0.png": "PNG0", "hoangducdt-video.script": "// s\n" };
    for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(stage, n), b);
    const f = craftedStream(tmp, path.join(themes, ".hoangducdt-video.src"), files);
    try {
        const env = { ...process.env, ...f.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: "true", PLYMOUTH_BOOT_DIR: boot };
        const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8", env });
        assert.notEqual(r.status, 0, "a FIFO in the stream is refused");
        assert.equal(fs.readFileSync(f.log, "utf8").trim(), "700");
        assert.deepEqual(fs.readdirSync(themes), [], "nothing installed, nothing left behind");
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
