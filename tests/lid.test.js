// 6.157.7: closing the lid — lib/lid.js and the root helper scripts/lid.sh (pkexec) on an isolated tree,
// its install + polkit action
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const D = require("../lib/lid.js");

test("parse: logind's properties + CanHibernate; an empty 'on power' follows 'on battery'", () => {
    assert.deepStrictEqual(D.parse('s "suspend"\ns ""\ns "ignore"\ns "na"\n'), { battery: "suspend", ac: "suspend", docked: "ignore", canHibernate: false });
    assert.deepStrictEqual(D.parse('s "lock"\ns "ignore"\ns "suspend"\ns "yes"\n'), { battery: "lock", ac: "ignore", docked: "suspend", canHibernate: true });
    assert.strictEqual(D.parse(""), null);
    assert.strictEqual(D.parse('s "suspend"\n'), null);
});

test("argv: only logind's actions", () => {
    assert.deepStrictEqual(D.argv("suspend", "lock", "ignore"), ["pkexec", D.HELPER, "set", "suspend", "lock", "ignore"]);
    assert.strictEqual(D.argv("poweroff", "lock", "ignore"), null);
    assert.strictEqual(D.argv("suspend", "lock", "hibernate"), null);
    assert.strictEqual(D.argv("suspend\nKillUserProcesses=yes", "lock", "ignore"), null);
});

test("lid.sh: set writes logind's keys + reloads; the installer's file is ours; a foreign one untouched", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-lid-")), conf = path.join(d, "logind.conf.d", "zz-hoangducdt-lid.conf"), log = path.join(d, "reload.log");
    const stub = path.join(d, "reload");
    fs.writeFileSync(stub, "#!/bin/sh\necho reload >> '" + log + "'\n", { mode: 0o755 });
    const run = (...a) => spawnSync("bash", [path.join(__dirname, "../scripts/lid.sh"), ...a], { encoding: "utf8", env: { ...process.env, LID_CONF: conf, LID_RELOAD: stub } });
    try {
        fs.mkdirSync(path.dirname(conf));
        // the installer's exact form (hoangducdt-dot modules/93-laptop.sh)
        fs.writeFileSync(conf, "[Login]\nHandleLidSwitch=suspend\nHandleLidSwitchExternalPower=suspend\nHandleLidSwitchDocked=ignore\n");
        let r = run("set", "lock", "ignore", "suspend");
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(fs.readFileSync(conf, "utf8"), /^# hoangducdt.*\n\[Login\]\nHandleLidSwitch=lock\nHandleLidSwitchExternalPower=ignore\nHandleLidSwitchDocked=suspend\n$/);
        assert.strictEqual(fs.readFileSync(log, "utf8"), "reload\n");
        for (const bad of [["set", "poweroff", "lock", "ignore"], ["set", "lock", "lock", "lock"], ["set", "lock", "lock"], ["set", "lock\nX=1", "lock", "ignore"], ["nope"]])
            assert.notStrictEqual(run(...bad).status, 0, JSON.stringify(bad));
        assert.strictEqual(run("clear").status, 0);
        assert.throws(() => fs.readFileSync(conf), { code: "ENOENT" }, "cleared: the file is gone");
        fs.writeFileSync(conf, "[Login]\nHandleLidSwitch=ignore\nKillUserProcesses=yes\n");
        assert.notStrictEqual(run("set", "lock", "lock", "ignore").status, 0);
        assert.notStrictEqual(run("clear").status, 0);
        assert.strictEqual(fs.readFileSync(conf, "utf8"), "[Login]\nHandleLidSwitch=ignore\nKillUserProcesses=yes\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("lid: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/lid\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/lid:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/lid"/);
    assert.match(fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8"), /exec\.path">\/usr\/lib\/hoangducdt\/lid</);
});
