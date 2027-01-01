const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const repo = path.join(__dirname, "..");

test("real-admin-check: reads every helper of install.sh and reports a missing or old copy under SYSROOT", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "admchk-"));
    try {
        const run = () => spawnSync("bash", [path.join(repo, "scripts/real-admin-check.sh"), repo], { env: { ...process.env, SYSROOT: root }, encoding: "utf8" });
        let r = run();
        const want = (fs.readFileSync(path.join(repo, "scripts/install.sh"), "utf8").match(/:\$SYSROOT\/[^"]+:[0-7]+"/g) || []).length;
        assert.ok(want >= 10);
        assert.equal(r.status, 1);
        assert.match(r.stdout, new RegExp(want + " checked, " + want + " not current"));
        fs.mkdirSync(path.join(root, "usr/lib/hoangducdt"), { recursive: true });
        fs.copyFileSync(path.join(repo, "scripts/nm-dns.sh"), path.join(root, "usr/lib/hoangducdt/nm-dns"));
        fs.chmodSync(path.join(root, "usr/lib/hoangducdt/nm-dns"), 0o700);
        fs.writeFileSync(path.join(root, "usr/lib/hoangducdt/lid"), "old\n");
        r = run();
        assert.match(r.stdout, /MODE {4}\S+\/usr\/lib\/hoangducdt\/nm-dns/);
        assert.match(r.stdout, /OLD {5}\S+\/usr\/lib\/hoangducdt\/lid/);
        assert.match(r.stdout, /MISSING \S+\/usr\/lib\/hoangducdt\/login-ctl/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
