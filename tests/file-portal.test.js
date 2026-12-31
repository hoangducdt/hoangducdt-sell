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
        XDG_CURRENT_DESKTOP: opts.desktop ?? "niri", SELL_PORTAL_SYSROOT: sys, SELL_FILES_BINDIR: p("bin"), SYSTEMCTL: p("systemctl"), BUSCTL: p("busctl"), SELL_FILES_BUILD: p("build"), SELL_PORTAL_NAUTILUS: opts.nautilus ?? "sh",
    };
    const run = (...args) => spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8", env });
    const read = (...a) => fs.readFileSync(p(...a), "utf8");
    const has = (...a) => fs.existsSync(p(...a));
    const calls = () => (has("calls") ? read("calls") : "");
    return { root, p, env, run, read, has, calls, done: () => fs.rmSync(root, { recursive: true }) };
}

const DROPIN = ["config", "systemd", "user", "xdg-desktop-portal.service.d", "hoangducdt-sell.conf"];
const SERVICE = ["data", "dbus-1", "services", "org.freedesktop.impl.portal.desktop.sell.service"];
const PORTAL = ["data", "hoangducdt", "portal", "xdg-desktop-portal"];

test("file-portal on: Sell's own portal folder first for the portal service, the chooser set to sell then the old ones; off gives the chooser back and keeps screen sharing; remove takes it all away", () => {
    const r = rig();
    assert.equal(r.run("status").stdout.trim(), "off");
    const on = r.run("on");
    assert.equal(on.status, 0, on.stderr);
    assert.equal(r.run("status").stdout.trim(), "on");
    assert.match(r.read(...PORTAL, "portals", "sell.portal"), /^DBusName=org\.freedesktop\.impl\.portal\.desktop\.sell$/m);
    assert.match(r.read(...PORTAL, "portals", "sell.portal"), /^Interfaces=org\.freedesktop\.impl\.portal\.FileChooser;org\.freedesktop\.impl\.portal\.ScreenCast;/m);
    const conf = r.read(...PORTAL, "niri-portals.conf");
    assert.match(conf, /^org\.freedesktop\.impl\.portal\.FileChooser=sell;gtk;gnome;$/m);
    assert.match(conf, /^org\.freedesktop\.impl\.portal\.Access=gtk;$/m);
    assert.match(conf, /^default=gnome;gtk;$/m);
    for (const i of ["ScreenCast", "Screenshot", "Wallpaper", "Background", "Usb", "Settings"]) assert.match(conf, new RegExp(`^org\\.freedesktop\\.impl\\.portal\\.${i}=sell;gnome;gtk;$`, "m"));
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
    assert.equal(off.stdout.trim(), "off");
    assert.equal(r.run("status").stdout.trim(), "off");
    assert.doesNotMatch(r.read(...PORTAL, "niri-portals.conf"), /FileChooser/, "the system's own chooser answers");
    assert.match(r.read(...PORTAL, "niri-portals.conf"), /ScreenCast=sell;/, "screen sharing does not depend on the chooser setting");
    assert.equal(r.run("remove").status, 0);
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
    assert.match(bare.read(...PORTAL, "niri-portals.conf"), /^\[preferred\]\norg\.freedesktop\.impl\.portal\.FileChooser=sell;\*;$/m);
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
    const odd = spawnSync("bash", [SCRIPT, "on"], { encoding: "utf8", env: { ...process.env, XDG_DATA_HOME: r.p("da ta"), XDG_CONFIG_HOME: r.p("config"), XDG_CONFIG_DIRS: r.p("etcxdg"), XDG_CURRENT_DESKTOP: "niri", SELL_PORTAL_SYSROOT: r.p("sys"), SELL_FILES_BINDIR: r.p("bin"), SYSTEMCTL: r.p("systemctl"), BUSCTL: "false" } });
    assert.equal(odd.status, 3);
    assert.equal(odd.stdout.trim(), "blocked:path");
    assert.equal(r.run("maybe").status, 2);
    r.done();
});

test("file-portal auto: on by itself at the first start, untouched after that, never against the user's choice; remove leaves no choice behind", () => {
    const r = rig(), once = "--user daemon-reload\n--user try-restart xdg-desktop-portal.service\n";
    assert.equal(r.run("auto").stdout.trim(), "on");
    assert.equal(r.run("auto").stdout.trim(), "on");
    assert.equal(r.calls(), once);
    r.run("off");
    const settled = r.calls();
    assert.equal(r.run("auto").stdout.trim(), "off");
    assert.equal(r.calls(), settled, "no restart at every login");
    r.run("on");
    r.run("remove");
    assert.ok(!r.has(...SERVICE));
    assert.equal(r.run("auto").stdout.trim(), "on");
    fs.rmSync(r.p("bin", "sell-files"));
    r.run("remove");
    assert.equal(r.run("auto").stdout.trim(), "blocked:nobinary");
    assert.match(r.read(...PORTAL, "niri-portals.conf"), /^org\.freedesktop\.impl\.portal\.FileChooser=gtk;/m, "without Sell's helper the GTK chooser answers, not the one that needs Nautilus");
    const before = r.calls();
    r.run("auto");
    assert.equal(r.calls(), before, "no restart at every login");
    fs.writeFileSync(r.p("build"), `#!/bin/bash\nprintf '#!/bin/sh\\n' > "${r.p("bin", "sell-files")}"; chmod +x "${r.p("bin", "sell-files")}"\n`);
    assert.equal(r.run("auto").stdout.trim(), "on", "a clean install builds the helper first");
    r.done();
});

test("file-portal auto: after an update the old helper that still answers is stopped, a current one is left alone", async () => {
    const r = rig(), bin = r.p("bin", "sell-files"), { spawn } = require("node:child_process");
    fs.copyFileSync("/usr/bin/sleep", bin);
    const old = spawn(bin, ["60"]), gone = new Promise(done => old.on("exit", (_, signal) => done(signal)));
    fs.writeFileSync(r.p("busctl"), `#!/bin/sh\necho "u ${old.pid}"\n`, { mode: 0o755 });
    try {
        r.run("auto");
        const before = r.calls();
        r.run("auto");
        assert.equal(r.calls(), before);
        assert.ok(fs.existsSync(`/proc/${old.pid}`) && old.exitCode === null);
        fs.copyFileSync("/usr/bin/sleep", bin + ".new");
        fs.renameSync(bin + ".new", bin);
        assert.equal(r.run("auto").stdout.trim(), "on");
        assert.equal(await gone, "SIGTERM");
        assert.notEqual(r.calls(), before, "the portal asks the new helper what it can do");
    } finally { old.kill(); r.done(); }
});

test("file-portal auto: an old helper that ignores the request to stop is ended before the portal starts again", async () => {
    const r = rig(), bin = r.p("bin", "sell-files"), { spawn } = require("node:child_process");
    fs.copyFileSync("/usr/bin/sleep", bin);
    const old = spawn("sh", ["-c", 'trap "" TERM; exec "$0" 60', bin]), gone = new Promise(done => old.on("exit", (_, signal) => done(signal)));
    while (fs.readlinkSync(`/proc/${old.pid}/exe`) !== bin) await new Promise(done => setTimeout(done, 20));
    fs.writeFileSync(r.p("busctl"), `#!/bin/sh\necho "u ${old.pid}"\n`, { mode: 0o755 });
    try {
        fs.copyFileSync("/usr/bin/sleep", bin + ".new");
        fs.renameSync(bin + ".new", bin);
        assert.equal(r.run("auto").stdout.trim(), "on");
        assert.equal(await Promise.race([gone, new Promise(done => setTimeout(done, 3000, "still there"))]), "SIGKILL");
    } finally { old.kill("SIGKILL"); r.done(); }
});

test("file-portal auto: an old helper that cannot be ended is reported, nothing is written or restarted, and the next start tries again", () => {
    const r = rig(), bin = r.p("bin", "sell-files"), { spawn } = require("node:child_process");
    fs.copyFileSync("/usr/bin/sleep", bin);
    const old = spawn(bin, ["60"]);
    fs.writeFileSync(r.p("busctl"), `#!/bin/sh\necho "u ${old.pid}"\n`, { mode: 0o755 });
    try {
        fs.copyFileSync("/usr/bin/sleep", bin + ".new");
        fs.renameSync(bin + ".new", bin);
        r.env["BASH_FUNC_kill%%"] = "() { return 1; }";
        const stuck = r.run("auto");
        assert.equal(stuck.stdout.trim(), "blocked:stuck");
        assert.equal(stuck.status, 3);
        assert.equal(r.calls(), "");
        assert.ok(!r.has(...SERVICE));
        delete r.env["BASH_FUNC_kill%%"];
        assert.equal(r.run("auto").stdout.trim(), "on");
        assert.match(r.calls(), /try-restart/);
    } finally { old.kill("SIGKILL"); r.done(); }
});

test("no app that Sell replaced is installed by Sell", () => {
    for (const f of ["required.txt", "optional.txt"]) {
        const names = fs.readFileSync(path.join(__dirname, "..", "packages", f), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]);
        for (const n of names) assert.doesNotMatch(n, /^(xdg-desktop-portal-gnome|nautilus.*|gnome-disk-utility|micro|ark|file-roller|loupe|papers|evince|vlc|pavucontrol|meld|mission-center|ghost-downloader.*|gnome-text-editor|gnome-system-monitor)$/, f);
    }
});

test("file-portal off without Nautilus: the system's choice is the GTK chooser, since the GNOME one needs Nautilus", () => {
    const r = rig({ nautilus: "no-such-program" });
    r.run("auto");
    assert.equal(r.run("off").stdout.trim(), "off");
    assert.equal(r.run("status").stdout.trim(), "off");
    assert.match(r.read(...PORTAL, "niri-portals.conf"), /FileChooser=gtk;/);
    assert.match(r.read(...PORTAL, "niri-portals.conf"), /ScreenCast=sell;/);
    assert.equal(r.run("auto").stdout.trim(), "off");
    assert.equal(r.run("on").stdout.trim(), "on");
    assert.match(r.read(...PORTAL, "niri-portals.conf"), /FileChooser=sell;gtk;gnome;/);
    r.run("remove");
    assert.ok(!r.has(...DROPIN) && !r.has("data", "hoangducdt", "portal"));
    r.done();
});
