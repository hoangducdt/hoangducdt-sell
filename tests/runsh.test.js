const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const apart = d => ({ HOME: d, SELL_FILE_PORTAL: path.join(d, "helper"), SELL_BROWSER_LINK: path.join(d, "helper") });

test("run.sh: qs without GTK (generic platform theme), the icon theme from gsettings, default arguments", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-run-"));
    try {
        fs.writeFileSync(path.join(d, "qs"), '#!/bin/sh\necho "args=$* theme=$QT_QPA_PLATFORMTHEME icons=$QS_ICON_THEME"\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "gsettings"), "#!/bin/sh\necho \"'Papirus-Dark'\"\n", { mode: 0o755 });
        const run = (...a) => spawnSync("sh", [path.join(root, "scripts/run.sh"), ...a], { encoding: "utf8", env: { ...process.env, ...apart(d), PATH: d + ":" + process.env.PATH, QT_QPA_PLATFORMTHEME: "gtk3" } }).stdout.trim();
        assert.equal(run(), "args=-n -c hoangducdt theme=generic icons=Papirus-Dark");
        assert.equal(run("-c", "x"), "args=-c x theme=generic icons=Papirus-Dark");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("every way the shell is started goes through run.sh (niri autostart, Settings → Restart)", () => {
    assert.match(fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8"), /spawn-at-startup "%s"/);
    const M = require("../lib/maintenance.js");
    const cmd = M.restartCmd("hoangducdt", "/opt/sell");
    assert.match(cmd.join(" "), /kill >\/dev\/null 2>&1; do :; done; sleep 1; exec "\$2" -c "\$1"/);
    assert.equal(cmd[cmd.length - 1], "/opt/sell/scripts/run.sh");
});

test("qs-prune.sh: dead instances' folders and dangling links go; live ones and fresh ones stay (audit 3 R5#5)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-qsp-"));
    try {
        for (const s of ["by-id", "by-pid"]) fs.mkdirSync(path.join(d, s));
        const mk = (id, old) => { const p = path.join(d, "by-id", id); fs.mkdirSync(p); fs.writeFileSync(path.join(p, "log.log"), "x"); if (old) { const t = new Date(Date.now() - 600e3); fs.utimesSync(p, t, t); } return p; };
        const dead = mk("dead1", true), fresh = mk("fresh1", false), liveId = mk("live1", true);
        fs.symlinkSync(dead, path.join(d, "by-pid", "999999"));
        const bin = path.join(d, "bin"); fs.mkdirSync(bin); fs.copyFileSync("/usr/bin/sleep", path.join(bin, "qs"));
        const p = require("node:child_process").spawn(path.join(bin, "qs"), ["30"]);
        fs.symlinkSync(liveId, path.join(d, "by-pid", String(p.pid)));
        try {
            const r = spawnSync("sh", [path.join(root, "scripts/qs-prune.sh"), d], { encoding: "utf8" });
            assert.equal(r.status, 0, r.stderr);
            assert.ok(!fs.existsSync(dead), "dead instance removed");
            assert.ok(fs.existsSync(liveId), "live instance kept");
            assert.ok(fs.existsSync(fresh), "a starting instance kept");
            assert.ok(!fs.existsSync(path.join(d, "by-pid", "999999")), "dangling link removed");
        } finally { p.kill(); }
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("run.sh: the log leaves out the AT-SPI subscription warning; the person's rules win (audit 5 R5#4)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-run-"));
    try {
        fs.writeFileSync(path.join(d, "qs"), '#!/bin/sh\necho "$QT_LOGGING_RULES"\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "gsettings"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        const env0 = { ...process.env, ...apart(d), PATH: d + ":" + process.env.PATH }; delete env0.QT_LOGGING_RULES;
        const run = env => spawnSync("sh", [path.join(root, "scripts/run.sh")], { encoding: "utf8", env: { ...env0, ...env } }).stdout.trim();
        assert.equal(run({}), "qt.accessibility.atspi.warning=false");
        assert.equal(run({ QT_LOGGING_RULES: "qt.accessibility.atspi.warning=true" }), "qt.accessibility.atspi.warning=false;qt.accessibility.atspi.warning=true");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("a test that starts run.sh never reaches the real session's portal or browser links", () => {
    for (const f of fs.readdirSync(__dirname).filter(n => n.endsWith(".test.js"))) {
        const text = fs.readFileSync(path.join(__dirname, f), "utf8");
        for (const m of text.matchAll(/spawnSync\("sh", \[path\.join\(root, "scripts\/run\.sh"\).*/g)) assert.match(m[0], /apart\(d\)|env0/, f);
    }
});
