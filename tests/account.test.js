// 6.157.6: the account in Settings — lib/account.js and the root helper scripts/autologin.sh (pkexec) on an
// isolated tree, its install + polkit action
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const A = require("../lib/account.js");

test("parsePasswd: the user, the full name (GECOS first field), the shell", () => {
    assert.deepStrictEqual(A.parsePasswd("u:x:1000:1000:Hoàng Đức,,,:/home/u:/usr/bin/fish\n"), { user: "u", name: "Hoàng Đức", shell: "/usr/bin/fish" });
    assert.deepStrictEqual(A.parsePasswd("u:x:1000:1000::/home/u:/bin/bash"), { user: "u", name: "", shell: "/bin/bash" });
    assert.deepStrictEqual(A.parsePasswd(""), { user: "", name: "", shell: "" });
});

test("shells: login shells only, one path each (/usr/bin first), the current path kept", () => {
    const etc = "# Pathnames\n\n/bin/sh\n/bin/bash\n/bin/rbash\n/usr/bin/sh\n/usr/bin/bash\n/usr/bin/rbash\n/usr/bin/systemd-home-fallback-shell\n/usr/bin/git-shell\n/usr/bin/fish\n/bin/fish\n/usr/bin/nologin\n";
    assert.deepStrictEqual(A.shells(etc, "/usr/bin/fish"), [{ path: "/usr/bin/bash", name: "bash" }, { path: "/usr/bin/fish", name: "fish" }]);
    assert.strictEqual(A.shells(etc, "/bin/bash").find(s => s.name === "bash").path, "/bin/bash");
    assert.deepStrictEqual(A.shells("", ""), []);
});

test("nameOk / chfnArgv / chshArgv / passwdArgv", () => {
    assert.ok(A.nameOk("Hoàng Đức"));
    for (const bad of ["", "  ", "a:b", "a,b", "a=b", "a\nb", "x".repeat(65)]) assert.ok(!A.nameOk(bad), JSON.stringify(bad));
    assert.deepStrictEqual(A.chfnArgv(" Hoàng Đức "), ["chfn", "-f", "Hoàng Đức"]);
    assert.strictEqual(A.chfnArgv("a,b"), null);
    const list = [{ path: "/usr/bin/fish", name: "fish" }];
    assert.deepStrictEqual(A.chshArgv("/usr/bin/fish", list), ["chsh", "-s", "/usr/bin/fish"]);
    assert.strictEqual(A.chshArgv("/tmp/evil", list), null);
    assert.deepStrictEqual(A.passwdArgv(), ["passwd"]);
});

test("autologin: SDDM's files in order, the last [Autologin] User wins; ours or not; sessions", () => {
    const t = `@@FILE /etc/sddm.conf.d/hoangducdt.conf\n[Theme]\nCurrent=hoangducdt\n@@FILE ${A.CONF}\n# hoangducdt\n[Autologin]\nUser=u\nSession=niri.desktop\n`;
    assert.deepStrictEqual(A.autologin(t), { user: "u", session: "niri.desktop", from: A.CONF, ours: true });
    const other = A.autologin(t + "@@FILE /etc/sddm.conf\n[Autologin]\nUser=v\n");
    assert.strictEqual(other.user, "v");
    assert.strictEqual(other.ours, false);
    assert.strictEqual(A.autologin("@@FILE /etc/sddm.conf\n[General]\nUser=x\n").user, "");
    assert.deepStrictEqual(A.sessions("weston.desktop\nniri.desktop\nbad name.desktop\nREADME\n"), ["niri.desktop", "weston.desktop"]);
    assert.deepStrictEqual(A.autologinArgv("niri.desktop", ["niri.desktop"]), ["pkexec", A.HELPER, "set", "niri.desktop"]);
    assert.deepStrictEqual(A.autologinArgv("", []), ["pkexec", A.HELPER, "clear"]);
    assert.strictEqual(A.autologinArgv("-", ["niri.desktop"]), null);
});

test("autologin.sh: set for the caller only (PKEXEC_UID), a real session; clear; a foreign file untouched", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-autologin-")), conf = path.join(d, "conf.d", "zz-hoangducdt-autologin.conf"), ses = path.join(d, "sessions");
    fs.mkdirSync(ses);
    fs.writeFileSync(path.join(ses, "niri.desktop"), "");
    const me = os.userInfo();
    const run = (args, uid = String(me.uid)) => spawnSync("bash", [path.join(__dirname, "../scripts/autologin.sh"), ...args],
        { encoding: "utf8", env: { ...process.env, AUTOLOGIN_CONF: conf, AUTOLOGIN_SESSIONS: ses, PKEXEC_UID: uid } });
    try {
        if (me.uid >= 1000) {
            const r = run(["set", "niri.desktop"]);
            assert.strictEqual(r.status, 0, r.stderr);
            const t = fs.readFileSync(conf, "utf8");
            assert.match(t, new RegExp("^\\[Autologin\\]\\nUser=" + me.username + "\\nSession=niri\\.desktop\\nRelogin=false$", "m"));
            assert.deepStrictEqual(A.autologin("@@FILE " + A.CONF + "\n" + t), { user: me.username, session: "niri.desktop", from: A.CONF, ours: true });
        }
        for (const [args, uid] of [[["set", "missing.desktop"]], [["set", "../x.desktop"]], [["set", "niri.desktop\nUser=root"]], [["set", "niri.desktop"], "0"], [["set", "niri.desktop"], ""], [["set", "niri.desktop"], "1000;id"], [["nope"]]])
            assert.notStrictEqual(run(args, uid).status, 0, JSON.stringify([args, uid]));
        assert.strictEqual(run(["clear"]).status, 0);
        assert.throws(() => fs.readFileSync(conf), { code: "ENOENT" }, "cleared: the file is gone");
        assert.strictEqual(run(["clear"]).status, 0, "nothing there: fine");
        fs.mkdirSync(path.dirname(conf), { recursive: true });
        fs.writeFileSync(conf, "[Autologin]\nUser=someone\n");
        assert.notStrictEqual(run(["clear"]).status, 0);
        assert.notStrictEqual(run(["set", "niri.desktop"]).status, 0);
        assert.strictEqual(fs.readFileSync(conf, "utf8"), "[Autologin]\nUser=someone\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("autologin: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/autologin\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/autologin:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/autologin"/);
    assert.match(fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8"), /exec\.path">\/usr\/lib\/hoangducdt\/autologin</);
});
