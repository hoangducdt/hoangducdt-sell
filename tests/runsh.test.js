const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");

// 4.16 M#2: GTK3 (Qt's gtk3 platform theme) crashed the shell when monitors went off / on quickly.
// Every start goes through scripts/run.sh: Qt's own theme + the icon theme from gsettings.
test("run.sh: qs without GTK (generic platform theme), the icon theme from gsettings, default arguments", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-run-"));
    try {
        fs.writeFileSync(path.join(d, "qs"), '#!/bin/sh\necho "args=$* theme=$QT_QPA_PLATFORMTHEME icons=$QS_ICON_THEME"\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "gsettings"), "#!/bin/sh\necho \"'Papirus-Dark'\"\n", { mode: 0o755 });
        const run = (...a) => spawnSync("sh", [path.join(root, "scripts/run.sh"), ...a], { encoding: "utf8", env: { ...process.env, PATH: d + ":" + process.env.PATH, QT_QPA_PLATFORMTHEME: "gtk3" } }).stdout.trim();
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
