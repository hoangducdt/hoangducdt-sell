const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "..", "scripts", "file-portal.sh");
const NIRI_CONF = "[preferred]\ndefault=gnome;gtk;\norg.freedesktop.impl.portal.Access=gtk;\n";

function rig(opts = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "file-portal-"));
    const p = (...a) => path.join(root, ...a);
    const sys = p("sys");
    fs.mkdirSync(path.join(sys, "usr/share/xdg-desktop-portal"), { recursive: true });
    if (opts.conf !== null) fs.writeFileSync(path.join(sys, "usr/share/xdg-desktop-portal/niri-portals.conf"), opts.conf ?? NIRI_CONF);
    fs.mkdirSync(path.join(sys, "usr/lib"), { recursive: true });
    if (opts.portal !== false) fs.writeFileSync(path.join(sys, "usr/lib/xdg-desktop-portal"), "", { mode: 0o755 });
    fs.mkdirSync(p("bin"), { recursive: true });
    if (opts.binary !== false) fs.writeFileSync(p("bin", "sell-files"), "#!/bin/sh\n", { mode: 0o755 });
    fs.writeFileSync(p("systemctl"), `#!/bin/sh\necho "$*" >> "${p("calls")}"\n`, { mode: 0o755 });
    fs.mkdirSync(p("data", "dbus-1", "services"), { recursive: true });
    fs.writeFileSync(p("data", "dbus-1", "services", "other.service"), "keep");
    const env = {
        PATH: process.env.PATH, HOME: p("home"), XDG_DATA_HOME: p("data"), XDG_CONFIG_HOME: p("config"), XDG_CONFIG_DIRS: p("etcxdg"),
        XDG_CURRENT_DESKTOP: opts.desktop ?? "niri", SELL_PORTAL_SYSROOT: sys, SELL_FILES_BINDIR: p("bin"), SYSTEMCTL: p("systemctl"),
    };
    const run = (...args) => spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8", env });
    const read = (...a) => fs.readFileSync(p(...a), "utf8");
    const has = (...a) => fs.existsSync(p(...a));
    const calls = () => (has("calls") ? read("calls") : "");
    return { root, p, run, read, has, calls, done: () => fs.rmSync(root, { recursive: true }) };
}

const DROPIN = ["config", "systemd", "user", "xdg-desktop-portal.service.d", "hoangducdt-sell.conf"];
const SERVICE = ["data", "dbus-1", "services", "org.freedesktop.impl.portal.desktop.sell.service"];
const PORTAL = ["data", "hoangducdt", "portal", "xdg-desktop-portal"];

test("file-portal on: Sell's own portal folder first for the portal service, the chooser set to sell then the old ones; off takes it all away", () => {
    const r = rig();
    assert.equal(r.run("status").stdout.trim(), "off");
    const on = r.run("on");
    assert.equal(on.status, 0, on.stderr);
    assert.equal(r.run("status").stdout.trim(), "on");
    assert.match(r.read(...PORTAL, "portals", "sell.portal"), /^DBusName=org\.freedesktop\.impl\.portal\.desktop\.sell$/m);
    assert.match(r.read(...PORTAL, "portals", "sell.portal"), /^Interfaces=org\.freedesktop\.impl\.portal\.FileChooser$/m);
    const conf = r.read(...PORTAL, "niri-portals.conf");
    assert.match(conf, /^org\.freedesktop\.impl\.portal\.FileChooser=sell;gnome;gtk;$/m);
    assert.match(conf, /^org\.freedesktop\.impl\.portal\.Access=gtk;$/m);
    assert.match(conf, /^default=gnome;gtk;$/m);
    const svc = r.read(...SERVICE);
    assert.match(svc, /^Name=org\.freedesktop\.impl\.portal\.desktop\.sell$/m);
    assert.ok(svc.includes(`Exec=${r.p("bin", "sell-files")} portal --app ${path.join(__dirname, "..", "scripts", "app.sh")}`), svc);
    const drop = r.read(...DROPIN);
    assert.match(drop, /^ExecStart=$/m);
    assert.ok(drop.includes(`exec ${r.p("sys", "usr/lib/xdg-desktop-portal")}`), drop);
    assert.ok(drop.includes(`$$1:$\${XDG_DATA_DIRS:-/usr/local/share:/usr/share}`), drop);
    assert.ok(drop.includes(` sh ${r.p("data", "hoangducdt", "portal")}`), drop);
    assert.match(r.calls(), /^--user daemon-reload\n--user try-restart xdg-desktop-portal\.service\n$/);

    const off = r.run("off");
    assert.equal(off.status, 0, off.stderr);
    assert.equal(r.run("status").stdout.trim(), "off");
    assert.ok(!r.has(...DROPIN) && !r.has(...SERVICE) && !r.has("data", "hoangducdt", "portal"));
    assert.equal(r.read("data", "dbus-1", "services", "other.service"), "keep");
    r.done();
});

test("file-portal on: an existing chooser line is replaced, not doubled; no system file still works", () => {
    const r = rig({ conf: "[preferred]\ndefault=gtk;\norg.freedesktop.impl.portal.FileChooser=kde;\n" });
    assert.equal(r.run("on").status, 0);
    const conf = r.read(...PORTAL, "niri-portals.conf");
    assert.equal(conf.match(/FileChooser=/g).length, 1);
    assert.match(conf, /^org\.freedesktop\.impl\.portal\.FileChooser=sell;kde;$/m);
    r.done();
    const bare = rig({ conf: null });
    assert.equal(bare.run("on").status, 0);
    assert.match(bare.read(...PORTAL, "niri-portals.conf"), /^\[preferred\]\ndefault=\*\norg\.freedesktop\.impl\.portal\.FileChooser=sell;\*;$/m);
    bare.done();
});

test("file-portal on refuses, writing nothing: the user's own portal config, a config in /etc, no sell-files, no portal service, no desktop name", () => {
    const cases = [
        [r => { fs.mkdirSync(r.p("config", "xdg-desktop-portal"), { recursive: true }); fs.writeFileSync(r.p("config", "xdg-desktop-portal", "portals.conf"), "x"); }, {}, "blocked:userconf"],
        [r => { fs.mkdirSync(r.p("etcxdg", "xdg-desktop-portal"), { recursive: true }); fs.writeFileSync(r.p("etcxdg", "xdg-desktop-portal", "niri-portals.conf"), "x"); }, {}, "blocked:userconf"],
        [r => { fs.mkdirSync(r.p("sys", "etc", "xdg-desktop-portal"), { recursive: true }); fs.writeFileSync(r.p("sys", "etc", "xdg-desktop-portal", "niri-portals.conf"), "x"); }, {}, "blocked:etcconf"],
        [() => {}, { binary: false }, "blocked:nobinary"],
        [() => {}, { portal: false }, "blocked:noportal"],
        [() => {}, { desktop: "" }, "blocked:nodesktop"],
    ];
    for (const [prep, opts, want] of cases) {
        const r = rig(opts);
        prep(r);
        assert.equal(r.run("status").stdout.trim(), want);
        const on = r.run("on");
        assert.equal(on.status, 3, want);
        assert.equal(on.stdout.trim(), want);
        assert.ok(!r.has(...DROPIN) && !r.has(...SERVICE) && !r.has("data", "hoangducdt", "portal"), want);
        assert.equal(r.calls(), "", want);
        r.done();
    }
});

test("file-portal: a folder name the unit file cannot carry safely is refused; unknown verbs show usage", () => {
    const r = rig();
    const odd = spawnSync("bash", [SCRIPT, "on"], { encoding: "utf8", env: { ...process.env, XDG_DATA_HOME: r.p("da ta"), XDG_CONFIG_HOME: r.p("config"), XDG_CONFIG_DIRS: r.p("etcxdg"), XDG_CURRENT_DESKTOP: "niri", SELL_PORTAL_SYSROOT: r.p("sys"), SELL_FILES_BINDIR: r.p("bin"), SYSTEMCTL: r.p("systemctl") } });
    assert.equal(odd.status, 3);
    assert.equal(odd.stdout.trim(), "blocked:path");
    assert.equal(r.run("maybe").status, 2);
    r.done();
});
