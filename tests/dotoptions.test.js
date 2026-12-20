// audit 11 R1#11: a DNS / lid choice changed in the shell was not saved for the system installer — its
// `install.sh --repair network|laptop`, `--config` without those keys, or `--resume` applied the older pick
// again and removed the shell's file. The shell writes the matching installer options into
// ~/.local/state/hoangducdt-dot/options.env (only those keys; the file only when the installer made it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const G = require("../lib/globaldns.js");
const D = require("../lib/lid.js");

test("globaldns.dotOptions: the installer's DNS options for the servers picked", () => {
    const cf = G.next("cloudflare", [], "");
    assert.deepEqual(G.dotOptions(cf, 1), { DNS_PROVIDER: "cloudflare", DNS_FALLBACK: "", DNS_IPV4: "", DNS_IPV6: "", DNS_OVER_TLS: "opportunistic" });
    assert.deepEqual(G.dotOptions(G.withFallbacks(cf, ["quad9", "google"]), 2), { DNS_PROVIDER: "cloudflare", DNS_FALLBACK: "quad9,google", DNS_IPV4: "", DNS_IPV6: "", DNS_OVER_TLS: "yes" });
    assert.deepEqual(G.dotOptions(["10.0.0.1", "fd00::1", "9.9.9.9#dns.quad9.net"], 0), { DNS_PROVIDER: "custom", DNS_FALLBACK: "", DNS_IPV4: "10.0.0.1,9.9.9.9#dns.quad9.net", DNS_IPV6: "fd00::1", DNS_OVER_TLS: "no" });
    assert.deepEqual(G.dotOptions([], null), { DNS_PROVIDER: "auto", DNS_FALLBACK: "", DNS_IPV4: "", DNS_IPV6: "", DNS_OVER_TLS: "no" });
});
test("lid.dotOptions: the installer's lid options", () => {
    assert.deepEqual(D.dotOptions("hibernate", "ignore"), { LID_ACTION: "hibernate", LID_ACTION_AC: "ignore" });
    assert.equal(D.dotOptions("explode", "ignore"), null);
});

const script = path.join(__dirname, "../scripts/dot-options.sh");
test("dot-options.sh: sets the allowed keys (others kept, a backup made), refuses others, needs the installer's file", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-dotopt-")), st = path.join(d, "state"), f = path.join(st, "hoangducdt-dot", "options.env");
    const run = (...a) => spawnSync("bash", [script, ...a], { encoding: "utf8", env: { ...process.env, XDG_STATE_HOME: st } });
    try {
        assert.equal(run("set", "DNS_PROVIDER=cloudflare").status, 0, "no installer: nothing to do, no error");
        assert.throws(() => fs.readFileSync(f), { code: "ENOENT" });
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, "DNS_PROVIDER=auto\nBACKUP_REPO=/x\nDNS_IPV4=1.2.3.4\n");
        const r = run("set", "DNS_PROVIDER=custom", "DNS_IPV4=10.0.0.1,9.9.9.9#dns.quad9.net", "DNS_OVER_TLS=no");
        assert.equal(r.status, 0, r.stderr);
        const t = fs.readFileSync(f, "utf8");
        assert.match(t, /^BACKUP_REPO=\/x$/m);
        assert.match(t, /^DNS_PROVIDER=custom$/m);
        // (printf %q, as the installer writes it: lib/picks.sh reads it back)
        assert.match(t, /^DNS_IPV4=10\.0\.0\.1\\,9\.9\.9\.9#dns\.quad9\.net$/m);
        assert.equal(t.match(/^DNS_PROVIDER=/gm).length, 1);
        assert.ok(fs.readdirSync(path.join(st, "hoangducdt", "cfg-backups")).some(n => n.startsWith("options.env.")));
        const before = t;
        assert.notEqual(run("set", "PATH=/tmp/evil").status, 0);
        assert.notEqual(run("set", "DNS_IPV4=a\nb").status, 0);
        assert.equal(fs.readFileSync(f, "utf8"), before, "a refused call changes nothing");
        assert.equal((fs.statSync(f).mode & 0o777).toString(8), "600");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test("QML: the DNS switch and the lid save the installer's options once their helper succeeded", () => {
    const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const v = rd("services/VpnExtra.qml"), l = rd("services/Lid.qml");
    assert.doesNotMatch(v, /globalDnsSet\.command = Proc\.run\(G\.argv/, "every global DNS run goes through _runGlobal");
    assert.match(v, /if \(code === 0 && sent\.length\) root\._saveForInstaller\(sent\)/);
    assert.match(v, /scripts\/dot-options\.sh/);
    assert.match(l, /code === 0 \? D\.dotOptions\(runner\.command\[3\], runner\.command\[4\]\)/);
    assert.match(l, /scripts\/dot-options\.sh/);
});
