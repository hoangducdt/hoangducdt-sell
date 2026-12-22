const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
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
    assert.match(v, /DotOptions\.set\(/);
    assert.match(l, /code === 0 \? D\.dotOptions\(runner\.command\[3\], runner\.command\[4\]\)/);
    assert.match(l, /DotOptions\.set\(/);
    assert.match(rd("services/DotOptions.qml"), /scripts\/dot-options\.sh/);
});

test("dot-options.sh: blank lines and comments stay, folders are allowed, an unchanged value writes nothing (audit 12 R1#9, R4#2)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-dotopt-")), st = path.join(d, "state"), f = path.join(st, "hoangducdt-dot", "options.env");
    const run = (...a) => spawnSync("bash", [script, ...a], { encoding: "utf8", env: { ...process.env, XDG_STATE_HOME: st } });
    try {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, "# picks\n\nONEDRIVE_DIR=/old\n=odd\nLID_ACTION=lock\n");
        let r = run("set", "ONEDRIVE_DIR=/data/Ổ của tôi");
        assert.equal(r.status, 0, r.stderr);
        const t = fs.readFileSync(f, "utf8");
        assert.match(t, /^# picks\n\nONEDRIVE_DIR=[^\n]+\n=odd\nLID_ACTION=lock\n$/);
        assert.equal(spawnSync("bash", ["-c", 'eval "$(grep ^ONEDRIVE_DIR= "$1")"; printf %s "$ONEDRIVE_DIR"', "sh", f], { encoding: "utf8" }).stdout, "/data/Ổ của tôi");
        const n = () => fs.readdirSync(path.join(st, "hoangducdt", "cfg-backups")).length, was = n();
        assert.equal(run("set", "ONEDRIVE_DIR=/data/Ổ của tôi").status, 0);
        assert.equal(n(), was);
        for (const bad of ["ONEDRIVE_DIR=relative", "GDRIVE_DIR=/a\nPATH=/x", "LID_ACTION=/a"]) assert.notEqual(run("set", bad).status, 0, bad);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("dot-options.sh: two writers at once keep both changes (audit 12 R1#9)", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-dotopt-")), st = path.join(d, "state"), f = path.join(st, "hoangducdt-dot", "options.env");
    try {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        for (let i = 0; i < 12; i++) {
            fs.writeFileSync(f, "DNS_PROVIDER=auto\nLID_ACTION=lock\n");
            const one = a => new Promise(done => spawn("bash", [script, "set", a], { env: { ...process.env, XDG_STATE_HOME: st } }).on("exit", done));
            await Promise.all([one("DNS_PROVIDER=quad9"), one("LID_ACTION=ignore")]);
            assert.equal(fs.readFileSync(f, "utf8"), "DNS_PROVIDER=quad9\nLID_ACTION=ignore\n");
        }
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("a drive folder changed in Settings reaches the installer's options, so a repair does not go back (audit 12 R4#2)", () => {
    const q = fs.readFileSync(path.join(__dirname, "../services/CloudDrive.qml"), "utf8");
    assert.match(q, /onMountDirChanged: if \(mountDir !== ""\) DotOptions\.set\(\[\(account === "onedrive" \? "ONEDRIVE_DIR=" : "GDRIVE_DIR="\) \+ mountDir\]\)/);
});
