"use strict";
// Clipboard history encrypted on disk (6.133.1): the cliphist database lives on tmpfs (~/.cache/cliphist a
// symlink to it); on disk only a gpg file, its passphrase a random key in the Secret Service. A fake
// secret-tool (a file for a keyring) and a real gpg in a throwaway GNUPGHOME.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const CC = require("../lib/clipcrypt.js");

const haveGpg = spawnSync("sh", ["-c", "command -v gpg"]).status === 0;

function sandbox() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
    const bin = path.join(root, "bin"), gnupg = path.join(root, "gnupg"), keyring = path.join(root, "keyring");
    fs.mkdirSync(bin); fs.mkdirSync(gnupg, { mode: 0o700 });
    // secret-tool store … (key on stdin) / lookup … / clear …; no keyring file dir → "locked" (exit 1)
    fs.writeFileSync(path.join(bin, "secret-tool"), `#!/bin/sh
k="${keyring}"
[ -n "$FAKE_NO_KEYRING" ] && exit 1
case "$1" in
  store) cat > "$k" ;;
  lookup) [ -s "$k" ] && cat "$k" || exit 1 ;;
  clear) rm -f "$k" ;;
esac
`, { mode: 0o755 });
    const dirs = { cache: path.join(root, "cache", "cliphist"), run: path.join(root, "run", "sell-cliphist"), enc: path.join(root, "state", "clipboard.gpg") };
    fs.mkdirSync(dirs.cache, { recursive: true });
    fs.mkdirSync(path.join(root, "run"));
    const env = Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH, GNUPGHOME: gnupg });
    function run(script, extra) {
        const r = spawnSync("sh", ["-c", script, "sh", dirs.cache, dirs.run, dirs.enc], { env: Object.assign({}, env, extra || {}), encoding: "utf8" });
        return r.status;
    }
    function done() { spawnSync("gpgconf", ["--homedir", gnupg, "--kill", "all"]); fs.rmSync(root, { recursive: true, force: true }); }
    return { root, dirs, keyring, run, done };
}

test("enable: key made, db moved to tmpfs, ~/.cache/cliphist a symlink, the gpg file 0600 without the text", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "SECRET-CLIP-TEXT");
        assert.equal(s.run(CC.ENABLE_SH), 0);
        assert.ok(fs.lstatSync(s.dirs.cache).isSymbolicLink());
        assert.equal(fs.readFileSync(path.join(s.dirs.run, "db"), "utf8"), "SECRET-CLIP-TEXT");
        assert.equal(fs.statSync(s.dirs.run).mode & 0o777, 0o700);
        // (one open file: its mode and its bytes, no stat-then-read)
        const fd = fs.openSync(s.dirs.enc, "r");
        try {
            assert.equal(fs.fstatSync(fd).mode & 0o777, 0o600);
            assert.ok(!fs.readFileSync(fd).includes("SECRET-CLIP-TEXT"));
        } finally { fs.closeSync(fd); }
        assert.ok(fs.readFileSync(s.keyring, "utf8").length >= 40);
    } finally { s.done(); }
});

test("load after a reboot (tmpfs gone): the history comes back; save writes the new state", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "v1");
        assert.equal(s.run(CC.ENABLE_SH), 0);
        fs.writeFileSync(path.join(s.dirs.run, "db"), "v2");
        assert.equal(s.run(CC.SAVE_SH), 0);
        fs.rmSync(s.dirs.run, { recursive: true });            // reboot
        assert.equal(s.run(CC.LOAD_SH), 0);
        assert.equal(fs.readFileSync(path.join(s.dirs.run, "db"), "utf8"), "v2");
        assert.ok(fs.lstatSync(s.dirs.cache).isSymbolicLink());
        assert.equal(s.run(CC.LOAD_SH), 0);                     // a shell reload: nothing changes
        assert.equal(fs.readFileSync(path.join(s.dirs.run, "db"), "utf8"), "v2");
    } finally { s.done(); }
});

test("keyring locked / absent: enable and load say 2 and write nothing; save before a load does nothing", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "plain");
        assert.equal(s.run(CC.ENABLE_SH, { FAKE_NO_KEYRING: "1" }), 2);
        assert.ok(!fs.lstatSync(s.dirs.cache).isSymbolicLink());
        assert.ok(!fs.existsSync(s.dirs.enc));
        assert.equal(s.run(CC.ENABLE_SH), 0);
        const before = fs.readFileSync(s.dirs.enc);
        fs.rmSync(s.dirs.run, { recursive: true });            // reboot, keyring still locked
        assert.equal(s.run(CC.LOAD_SH, { FAKE_NO_KEYRING: "1" }), 2);
        fs.mkdirSync(s.dirs.run, { recursive: true });
        fs.writeFileSync(path.join(s.dirs.run, "db"), "");      // cliphist made an empty one meanwhile
        assert.equal(s.run(CC.SAVE_SH), 0);
        assert.deepEqual(fs.readFileSync(s.dirs.enc), before);  // never overwritten by the empty db
    } finally { s.done(); }
});

test("a wrong key: load says 4 and keeps the encrypted file", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "x");
        assert.equal(s.run(CC.ENABLE_SH), 0);
        fs.writeFileSync(s.keyring, "not-the-key");
        fs.rmSync(s.dirs.run, { recursive: true });
        assert.equal(s.run(CC.LOAD_SH), 4);
        assert.ok(fs.existsSync(s.dirs.enc));
        assert.ok(!fs.existsSync(path.join(s.dirs.run, ".loaded")));
    } finally { s.done(); }
});

test("disable: the db back in ~/.cache/cliphist (decrypted when not loaded), no symlink, file and key gone", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "keep me");
        assert.equal(s.run(CC.ENABLE_SH), 0);
        fs.rmSync(s.dirs.run, { recursive: true });            // not loaded in this session
        assert.equal(s.run(CC.DISABLE_SH), 0);
        assert.ok(!fs.lstatSync(s.dirs.cache).isSymbolicLink());
        assert.equal(fs.readFileSync(path.join(s.dirs.cache, "db"), "utf8"), "keep me");
        assert.ok(!fs.existsSync(s.dirs.enc));
        assert.ok(!fs.existsSync(s.keyring));
    } finally { s.done(); }
});

test("a cliphist folder holding other files is left alone (3); a plaintext db left over is folded in or removed", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "a");
        fs.writeFileSync(path.join(s.dirs.cache, "other"), "b");
        assert.equal(s.run(CC.ENABLE_SH), 3);
        assert.ok(!fs.lstatSync(s.dirs.cache).isSymbolicLink());
        fs.rmSync(path.join(s.dirs.cache, "other"));
        assert.equal(s.run(CC.ENABLE_SH), 0);
        // after a reboot something ran cliphist before the shell: a real folder with a plaintext db again
        fs.rmSync(s.dirs.run, { recursive: true });
        fs.rmSync(s.dirs.cache);
        fs.mkdirSync(s.dirs.cache);
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "stray");
        assert.equal(s.run(CC.LOAD_SH), 0);
        assert.equal(fs.readFileSync(path.join(s.dirs.run, "db"), "utf8"), "a");   // the encrypted history wins
        assert.ok(fs.lstatSync(s.dirs.cache).isSymbolicLink());                     // the stray plaintext is gone
    } finally { s.done(); }
});

test("the key never reaches argv: secret-tool store reads it from stdin, gpg from fd 0", () => {
    for (const sh of [CC.ENABLE_SH, CC.LOAD_SH, CC.SAVE_SH, CC.DISABLE_SH]) {
        assert.ok(!/secret-tool store[^|]*\$k/.test(sh));
        assert.ok(!/--passphrase[ =]["$]/.test(sh));
    }
    assert.deepEqual(CC.argv(CC.SAVE_SH, "/c", "/r", "/e"), ["sh", "-c", CC.SAVE_SH, "sh", "/c", "/r", "/e"]);
});

test("save: nothing newer than the last save → the file is not written again; discard drops file and key", { skip: !haveGpg }, () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dirs.cache, "db"), "x");
        assert.equal(s.run(CC.ENABLE_SH), 0);
        const t = fs.statSync(s.dirs.enc).mtimeMs;
        assert.equal(s.run(CC.SAVE_SH), 0);
        assert.equal(fs.statSync(s.dirs.enc).mtimeMs, t);
        assert.equal(s.run(CC.DISCARD_SH), 0);
        assert.ok(!fs.existsSync(s.dirs.enc));
        assert.ok(!fs.existsSync(s.keyring));
    } finally { s.done(); }
});
