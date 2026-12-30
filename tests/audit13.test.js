const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const { qml, runQml } = require("./lib/qmlbox.js");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-a13-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test("niri-nodes.awk: a property inside a block does not swallow the next top node's argument (S1#2)", () => {
    const nodes = text => spawnSync("awk", ["-f", path.join(root, "scripts/niri-nodes.awk")], { input: text, encoding: "utf8" }).stdout.trim().split("\n").map(l => l.split("\t")).map(c => c[0] + ":" + c[3]);
    assert.deepEqual(nodes('window-rule { match app-id="x"; }\ninclude "a.kdl"\n'), ["window-rule:", "include:a.kdl"]);
    assert.deepEqual(nodes('binds { Mod+T repeat=false { spawn "true"; } }\ninclude "b.kdl"\ninclude optional=true "c.kdl"\n'), ["binds:", "include:b.kdl", "include:c.kdl"]);
});

test("window rules: comments beside a line kept as it is do not double on each save (S1#3)", () => {
    const R = require("../lib/winrules.js"), K = require("../lib/kdl.js");
    const pass = s => R.serialize(R.parse(s, K.parse));
    const one = pass('window-rule {\n    match app-id="a"\n    // note\n    /* block */\n    opacity 0.5\n    // tail\n    /* b2 */\n}\n// between\n/* b3 */\nwindow-rule { match app-id="b"; }\n');
    let s = one;
    for (let i = 0; i < 3; i++) s = pass(s);
    assert.equal(pass(s), s);
    assert.equal(s.replace(/^ +/gm, ""), one.replace(/^ +/gm, ""));
    for (const c of ["// note", "// tail", "// between", "/* block */", "/* b2 */", "/* b3 */"]) assert.equal(one.split(c).length, 2, c + "\n" + one);
});

test("window rules: a ring that is off keeps its width and colour (S1#8)", () => {
    const R = require("../lib/winrules.js"), K = require("../lib/kdl.js");
    const s = R.serialize(R.parse('window-rule {\n    focus-ring { off; width 3; active-color "#fff"; }\n    border { off; }\n}\n', K.parse));
    assert.match(s, /focus-ring \{\n\s+off\n\s+width 3\n\s+active-color "#fff"\n/);
    assert.match(s, /border \{ off; \}/);
});

test("restoring the oldest kept snapshot does not delete it first; a failed snapshot restores nothing (S1#15, S1#22)", t => {
    const B = require("../lib/cfgbackup.js"), d = tmp(t), src = path.join(d, "config.json"), dir = path.join(d, "b");
    fs.mkdirSync(dir); fs.writeFileSync(src, "{}");
    const names = ["01", "02", "03"].map(s => `config-20260101-0000${s}.json`);
    names.forEach((n, i) => fs.writeFileSync(path.join(dir, n), String(i)));
    const a = B.snapshotArgv(src, dir, "config-20260102-000000.json", 3, names[0]);
    assert.equal(spawnSync(a[0], a.slice(1), { encoding: "utf8" }).status, 0);
    assert.deepEqual(fs.readdirSync(dir).sort(), [...names, "config-20260102-000000.json"]);
    assert.equal(fs.readFileSync(path.join(dir, names[0]), "utf8"), "0");
    const q = read("services/ConfigBackup.qml");
    assert.match(q, /snapshotArgv\(Paths\.configFile, dir, B\.fileName\(new Date\(\)\), keep, file\)/);
    assert.match(q, /if \(f && code === 0\) \{ reader\.file = f/);
});

test("AI: a command's own exit code comes back, also past the output limit and after the time limit (S1#14)", () => {
    const A = require("../lib/ai.js");
    const run = (cmd, s) => { const a = A.runArgv(cmd, s); return spawnSync(a[0], a.slice(1), { encoding: "utf8", timeout: 20000 }); };
    let r = run("echo out; echo err >&2; exit 3", 10);
    assert.deepEqual([r.status, r.stdout], [3, "out\nerr\n"]);
    r = run("yes | head -c 200000; exit 0", 10);
    assert.deepEqual([r.status, r.stdout.length], [0, 16000]);
    r = run("echo a; sleep 5", 1);
    assert.deepEqual([r.status, r.stdout], [124, "a\n"]);
});

test("power: a machine without the performance mode cycles through the two it has (S1#17)", () => {
    const P = require("../lib/powerprofile.js"), two = P.modes(false);
    assert.deepEqual(two, ["power-saver", "balanced"]);
    assert.deepEqual([P.next(two, "power-saver"), P.next(two, "balanced"), P.next(two, "")], ["balanced", "power-saver", "power-saver"]);
    assert.equal(P.next(P.modes(true), "balanced"), "performance");
});

test("a failed download is tried again after a while, and soon after the network is back (S1#18)", { skip: !qml && "no qml6 here" }, () => {
    const r = runQml({
        files: { "RetryLater.qml": read("components/RetryLater.qml").replace("../lib/proc.js", "proc.js"), "proc.js": read("lib/proc.js") },
        singletons: { "services/Network": "property bool connected: false" },
        main: `import QtQuick
import QtQuick.Window
import qs.services
Window {
    RetryLater { id: r; onDue: log.push("due") }
    property var log: []
    Component.onCompleted: {
        r.failed(); r.failed(); log.push(r.interval, r.running);
        r.stop(); r.failed(); log.push(r.interval);
        Network.connected = true; log.push(r.interval, r.fails);
        r.succeeded(); log.push(r.running);
        r.active = false; r.failed(); log.push(r.running);
        console.log("LOG " + JSON.stringify(log)); Qt.quit();
    }
}`
    });
    assert.deepEqual(r.log, [30000, true, 60000, 3000, 0, false, false], r.out);
    for (const f of ["Weather", "AirQuality", "Feeds"]) assert.match(read(`services/${f}.qml`), /RetryLater \{[\s\S]*retry\.(failed|succeeded)\(\)|retry\.failed\(\)[\s\S]*RetryLater \{/, f);
});

test("clipboard: deleting or wiping saves the encrypted copy again once the list is changed (S1#16)", () => {
    const q = read("services/Clipboard.qml");
    for (const fn of ["remove", "wipe"]) assert.match(q.slice(q.indexOf(`function ${fn}(`)), /^[^}]*?\{[\s\S]*?\bclean\(\["sh", "-c"/, fn);
    assert.match(q, /id: cleaner\s+onExited: \{ if \(root\.cleaning\.length\) Qt\.callLater\(root\.cleanNext\); else \{ ClipCrypt\.save\(\); /);
});

test("clipboard: no text of an entry is in a command's arguments (S2#7)", () => {
    const C = require("../lib/clipboard.js");
    assert.equal(C.idOnly("12\tmy password"), "12\t");
    for (const f of ["services/Clipboard.qml", "modules/launcher/Launcher.qml"])
        for (const l of read(f).split("\n")) if (/cliphist (decode|delete)/.test(l) && /"\$1"/.test(l)) assert.ok(/idOnly\(/.test(l) || /"sh", line\]/.test(l) && read(f).includes("pinDecoder.line = C.idOnly"), f + ": " + l.trim());
});

test("system files the shell set are undone on --uninstall by each helper's clear, before the helpers go (S1#25)", t => {
    const d = tmp(t), bin = path.join(d, "bin"), sys = path.join(d, "sys"), log = path.join(d, "log"), home = path.join(d, "home");
    fs.mkdirSync(bin); fs.mkdirSync(home);
    fs.writeFileSync(path.join(bin, "sudo"), '#!/bin/sh\nexec "$@"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "systemctl"), "#!/bin/sh\n", { mode: 0o755 });
    const files = { autologin: "etc/sddm.conf.d/zz-hoangducdt-autologin.conf", lid: "etc/systemd/logind.conf.d/zz-hoangducdt-lid.conf", "nm-dns": "etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf", "lan-name": "etc/systemd/network/10-lan.link" };
    fs.mkdirSync(path.join(sys, "usr/lib/hoangducdt"), { recursive: true });
    for (const [h, f] of Object.entries(files)) {
        assert.ok(read(`scripts/${h}.sh`).includes("/" + f), h);
        fs.writeFileSync(path.join(sys, "usr/lib/hoangducdt", h), `#!/bin/sh\necho "${h} $*" >> "${log}"\nrm -f "${path.join(sys, f)}"\n`, { mode: 0o755 });
        if (h === "lan-name") continue;
        fs.mkdirSync(path.dirname(path.join(sys, f)), { recursive: true });
        fs.writeFileSync(path.join(sys, f), "x");
    }
    const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--uninstall", "--yes"], { encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), SELL_SYSROOT: sys } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(log, "utf8"), "autologin clear\nlid clear\nnm-dns clear\n");
    assert.ok(!fs.existsSync(path.join(sys, "usr/lib/hoangducdt/lid")));
});

test("options.env: a key written twice is left once with the new value; set-repo waits for the same lock (S1#9, S1#13)", async t => {
    const d = tmp(t), f = path.join(d, "hoangducdt-dot/options.env"), env = { ...process.env, XDG_STATE_HOME: d };
    fs.mkdirSync(path.dirname(f));
    fs.writeFileSync(f, "LID_ACTION=lock\nA=1\nLID_ACTION=suspend\n");
    assert.equal(spawnSync("bash", [path.join(root, "scripts/dot-options.sh"), "set", "LID_ACTION=ignore"], { env }).status, 0);
    assert.equal(fs.readFileSync(f, "utf8"), "LID_ACTION=ignore\nA=1\n");
    const { spawn } = require("node:child_process");
    const hold = spawn("flock", [path.join(d, "hoangducdt-dot/.options.lock"), "sh", "-c", "echo held; sleep 1"]);
    await new Promise(r => hold.stdout.once("data", r));
    const t0 = Date.now();
    assert.equal(spawnSync("bash", [path.join(root, "scripts/backup.sh"), "set-repo", "/mnt/b"], { env }).status, 0);
    assert.ok(Date.now() - t0 > 600);
    assert.equal(fs.readFileSync(f, "utf8"), "LID_ACTION=ignore\nA=1\nBACKUP_REPO=/mnt/b\n");
});

test("drives.sh: one parse error counts as an error (S1#7)", () => {
    const re = /sed -n '(s\/\^.*parse error.*?p)'/.exec(read("scripts/drives.sh"))[1];
    for (const [line, n] of [["1 parse error, 0 errors, 1 warning", "1"], ["3 parse errors, 1 error, 0 warnings", "3"], ["0 parse errors, 0 errors, 1 warning", "0"]])
        assert.equal(spawnSync("sed", ["-n", re], { input: line + "\n", encoding: "utf8" }).stdout.trim(), n, line);
    assert.match(read("scripts/drives.sh"), /LC_ALL=C findmnt --verify/);
});

test("text cut to a length never ends in half an emoji (S1#11)", () => {
    const whole = s => assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s), JSON.stringify(s));
    for (const n of [1, 31, 39, 98]) {
        const s = "a".repeat(n) + "😀".repeat(60);
        whole(require("../lib/ai.js").title(s));
        whole(require("../lib/dock.js").folderName(s));
        whole(require("../lib/wsname.js").clean(s));
        whole(require("../lib/welcome.js").userSubject(s));
        whole(require("../lib/niri.js").layoutShort(s));
    }
});

test("lyrics: a failed request is not kept as 'no lyrics' (S1#21)", () => {
    const q = read("services/Lyrics.qml");
    assert.match(q, /cb\(x\.status === 404, null\)/);
    assert.equal(q.match(/if \(!ok2?\) return missed\(k\);/g).length, 2);
    const missed = q.slice(q.indexOf("function missed("), q.indexOf("RetryLater {"));
    assert.match(missed, /loadedKey = "";[\s\S]*retry\.failed\(\)/);
    assert.doesNotMatch(missed, /cache/);
});

test("Bluetooth send: a long transfer that keeps moving is not given up; one that stands still is (S1#24)", t => {
    const d = tmp(t), n = path.join(d, "n");
    const fake = moving => fs.writeFileSync(path.join(d, "gdbus"), `#!/bin/sh
case "$*" in
  monitor*) exec sleep 20 ;;
  *CreateSession*) echo "(objectpath '/s',)" ;;
  *SendFile*) echo "(objectpath '/s/t', {})" ;;
  *Transfer1\\ Status*) i=$(cat "${n}" 2>/dev/null || echo 0); i=$((i + 1)); echo $i > "${n}"; [ $i -gt 25 ] && echo "(<'complete'>,)" || echo "(<'active'>,)" ;;
  *Transfer1\\ Transferred*) ${moving ? `echo "(<uint64 $(cat "${n}")>,)"` : 'echo "(<uint64 5>,)"'} ;;
esac
`, { mode: 0o755 });
    fs.writeFileSync(path.join(d, "sleep"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const script = path.join(d, "s.sh");
    fs.writeFileSync(script, read("scripts/bt-sendfile.sh").replace(/1200/g, "10"));
    const run = () => { fs.rmSync(n, { force: true }); return spawnSync("sh", [script, "AA:BB:CC:DD:EE:FF", __filename], { encoding: "utf8", timeout: 20000, env: { ...process.env, PATH: d + ":" + process.env.PATH, XDG_RUNTIME_DIR: d } }).stdout.trim(); };
    fake(true);
    assert.equal(run(), "@done");
    fake(false);
    assert.equal(run(), "@fail timeout");
});

test("python run by the shell never loads modules from the current folder (S2#5)", t => {
    const d = tmp(t);
    for (const m of ["json", "time", "tempfile"]) fs.writeFileSync(path.join(d, m + ".py"), 'open("ran", "w").close()\n');
    spawnSync("bash", [path.join(root, "scripts/claude-statusline.sh")], { cwd: d, input: "{}", env: { ...process.env, HOME: d, XDG_CACHE_HOME: d } });
    assert.ok(!fs.existsSync(path.join(d, "ran")));
    const files = spawnSync("git", ["ls-files", "scripts/*.sh", "*.qml", "lib/*.js"], { cwd: root, encoding: "utf8" }).stdout.trim().split("\n");
    for (const f of files) for (const l of read(f).split("\n")) assert.doesNotMatch(l, /\bpython3 (-c|- )|"python3", (?!"-I")(?!.*command)/, f + ": " + l.trim());
});

test("a drive label that starts with - still gives a notice (S2#6)", () => {
    const a = require("../lib/drives.js").noticeArgv({ name: "-BACKUP", fstype: "vfat" }, "app", "title", "Open");
    assert.deepEqual(a.slice(a.indexOf("--")), ["--", "title", "-BACKUP (vfat)"]);
});

test("changing the scale redraws every window that stays on screen (S3#3)", () => {
    assert.match(read("components/ScaleRepaint.qml"), /onRatioChanged: settled\.restart\(\)[\s\S]*Window\.window\?\.update\(\)/);
    for (const f of ["modules/bar/Bar", "modules/dock/Dock", "modules/background/Background", "modules/corners/Corners", "modules/widgets/WidgetHost", "modules/gamehud/HudWindow", "modules/gamehud/Crosshair",
        "modules/gamehud/GameDesk", "modules/edgehints/EdgeHint", "modules/osk/OskPanel", "modules/couch/CouchMode", "modules/dictation/DictationPill", "modules/quickactions/NotesWindow", "modules/settings/SettingsWindow", "components/DrawerWindow"])
        assert.match(read(f + ".qml"), /(Panel|Floating)Window \{\n\s*ScaleRepaint \{\}/, f);
});

test("hot edges are blocked only when every screen has a bar or dock there (S3#4)", () => {
    assert.match(read("modules/settings/pages/DockDesktopPage.qml"), /Quickshell\.screens\.every\(s => .*barEdgeFor\(s\.name\).*dockEdgeFor\(s\.name\)/);
});

test("a screen that is unplugged leaves no 'name of null' (S3#5)", () => {
    for (const f of ["bar/BarInfoDrawer", "bar/BarWindows", "bar/WinMenu", "dock/DockWindows"]) assert.doesNotMatch(read(`modules/${f}.qml`), /modelData\.name/, f);
});

test("a page that says 'press Install' has the button (S4#1)", () => {
    for (const f of fs.readdirSync(path.join(root, "modules/settings/pages"))) {
        const s = read("modules/settings/pages/" + f);
        if (/bấm Cài[,. ]/.test(s)) assert.match(s, /InstallChip \{/, f);
    }
});

test("light mode: what stands on the background without a card uses the desktop palette, like the clock (S4#2, S4#3)", () => {
    const lock = read("modules/lock/LockSurface.qml"), sddm = read("sddm/hoangducdt/Main.qml");
    const tint = s => /function tint\([^\n]*/.exec(s)[0];
    assert.doesNotMatch(tint(lock), /Theme\.colors/);
    assert.match(tint(sddm), /deskPal\.primary.*deskPal\.onSurface/);
    assert.match(lock, /GradientStop \{ position: 1; color: Theme\.deskColors\.m3surface \}/);
    assert.match(sddm, /GradientStop \{ position: 1; color: root\.cDesk \}/);
    assert.match(read("services/LoginTheme.qml"), /deskSurface: _hex\(d\.m3surface\)/);
    assert.match(read("modules/background/Background.qml"), /color: Theme\.deskColors\.m3surfaceDim/);
});

test("hidden Wi-Fi: busy is not called bad data (S4#4)", () => {
    assert.match(read("services/Network.qml"), /if \(!argv\) return "invalid";\s*if \(connProc\.running\) return "busy";/);
    assert.match(read("modules/settings/HiddenWifi.qml"), /bad = e === "invalid";/);
});

test("the default lock clock is centred over the date (S4#7)", () => {
    const L = require("../sddm/hoangducdt/layout.js");
    assert.equal(L.normalize(L.fromLegacy({})).widgets.find(w => w.type === "clock").opts.align, "center");
});

test("dates follow the language's order (S4#8)", () => {
    const D = require("../lib/datefmt.js"), d = new Date(2026, 11, 23), all = p => ["vi", "en", "zh"].map(l => D.fmt(d, p, l));
    assert.deepEqual(all("dddd, dd MMMM"), ["Thứ Tư, 23 Tháng 12", "Wednesday, 23 December", "12月23日 星期三"]);
    assert.equal(D.fmt(d, "dddd, dd MMMM yyyy", "zh"), "2026年12月23日 星期三");
    assert.equal(D.fmt(d, "dd MMMM yyyy", "zh"), "2026年12月23日");
    assert.deepEqual(["vi", "en", "zh"].map(l => D.monthTitle(2026, 11, l)), ["Tháng 12, 2026", "December, 2026", "2026年12月"]);
});

test("names of parts go through the translations (S4#9)", () => {
    for (const f of ["modules/network/NetworkPopup", "modules/syspanel/SystemPanel", "modules/settings/pages/NetworkPage", "modules/settings/pages/BarPage", "modules/dashboard/Dashboard"])
        assert.doesNotMatch(read(f + ".qml"), /(label|title|text|bluetooth|media|settings|workspaces): "(Bluetooth|Media|Settings|Workspaces)"/, f);
});

test("the welcome note is not an emergency and stays long enough to read (S4#11)", () => {
    const w = read("services/Welcome.qml"), cmd = w.slice(w.indexOf("function welcomeCmd"), w.indexOf("function updatedCmd"));
    assert.doesNotMatch(cmd, /critical/);
    assert.match(cmd, /"-t", "120000"/);
});

test("recent changes: merges are left out, audit codes are cut from the front (S4#12)", () => {
    const W = require("../lib/welcome.js");
    assert.equal(W.userSubject("Merge pull request #12 from a/b"), "");
    assert.equal(W.userSubject("Audit 12 R4#8, R4#11, R4#16 — Thanh tác vụ gọn hơn"), "Thanh tác vụ gọn hơn");
    assert.equal(W.userSubject("Thêm Merge hai ảnh"), "Thêm Merge hai ảnh");
});

test("niri pages: a missing file can be made where it is edited, and the note is this file's and keeps its place (S4#14, S4#15, S4#16)", () => {
    const note = read("modules/settings/SavedNote.qml");
    assert.match(note, /text: NiriCfg\.said\(file\) \|\| " "/);
    for (const f of fs.readdirSync(path.join(root, "modules/settings/pages"))) {
        const s = read("modules/settings/pages/" + f);
        assert.doesNotMatch(s, /NiriCfg\.message\b/, f);
        for (const m of s.matchAll(/NiriCfg\.edit\((page\.fileKey|"\w+")/g)) for (const c of ["MissingCfg", "SavedNote"]) assert.ok(s.includes(`${c} { file: ${m[1]} }`), `${f}: ${c} ${m[1]}`);
    }
});

test("lock screen: no video, clock or visualiser runs for nobody (S5#1–S5#5)", () => {
    const L = read("modules/lock/LockSurface.qml");
    assert.match(L, /readonly property bool dark: Idle\.blanking\s+autoPlay: !dark\s+onDarkChanged: dark \? pause\(\) : play\(\)\s+onSourceChanged: if \(!dark\) play\(\)/);
    assert.match(read("modules/background/WallpaperLayer.qml"), /onSourceChanged: if \(!hidden && visible\) play\(\)/);
    for (const m of L.matchAll(/\blive: ([^\n]+)/g)) assert.match(m[1], /root\.shown/);
    assert.match(L, /SystemClock \{ id: clock; precision: SystemClock\.Minutes; enabled: root\.shown \}/);
    assert.match(read("modules/bar/BarVisualiser.qml"), /active: !ShellState\.locked/);
    assert.match(read("modules/widgets/WidgetHost.qml"), /live: ShellState\.locked \? false :/);
});

test("every clock that ticks each second says when (S5#4)", () => {
    const files = spawnSync("git", ["ls-files", "*.qml"], { cwd: root, encoding: "utf8" }).stdout.trim().split("\n");
    for (const f of files) for (const m of read(f).matchAll(/SystemClock \{([^}]*)\}/g))
        if (/precision:\s*SystemClock\.Seconds\s*(;|$|\n)/.test(m[1])) assert.match(m[1], /enabled:/, f);
});

test("fastfetch logos: going back to a palette draws nothing; on battery nothing is drawn when there are logos (S5#6)", t => {
    const d = tmp(t), bin = path.join(d, "bin"), out = path.join(d, "out"), log = path.join(d, "log");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "magick"), `#!/bin/sh\n[ "$1" = -list ] && exit 0\necho x >> "${log}"\nfor a; do last=$a; done\necho "$*" | tail -c 30 > "$last"\n`, { mode: 0o755 });
    const drawn = () => fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").length - 1 : 0;
    const run = (c, ...more) => { const r = spawnSync("python3", ["-I", path.join(root, "scripts/gen-fetch-logos.py"), out, c, "#d0c1da", "#f3b7be", "#151218", ...more], { encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH } }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    run("#000001", "--cheap");
    const one = drawn();
    assert.equal(one, 6);
    const first = fs.readFileSync(path.join(out, "orbit.gif"), "utf8");
    assert.match(run("#000002", "--cheap"), /^later/);
    run("#000002");
    assert.equal(drawn(), 2 * one);
    assert.match(run("#000001", "--cheap"), /^kept/);
    assert.equal(drawn(), 2 * one);
    assert.equal(fs.readFileSync(path.join(out, "orbit.gif"), "utf8"), first);
    for (let i = 3; i < 8; i++) run("#00000" + i);
    assert.equal(fs.readdirSync(path.join(out, ".kept")).length, 4);
    assert.match(read("services/ThemeExport.qml"), /Battery\.onBattery \? \["--cheap"\] : \[\]/);
});

test("watching logind waits longer each time it fails (S5#7)", () => {
    const q = read("modules/lock/Lock.qml");
    assert.match(q, /plan = Proc\.restartPlan\(\{ fails: plan\.fails, since \}, Date\.now\(\), \{ base: 3000, cap: 300000 \}\);\s+relaunch\.interval = plan\.delay;/);
});

test("network profile: what is being typed stays when the list is read again or a save fails (S1#26)", () => {
    const page = read("modules/settings/pages/NetworkPage.qml"), card = read("modules/settings/NetProfileCard.qml");
    assert.match(page, /model: JSON\.parse\(uuids\)\s+NetProfileCard \{/);
    assert.match(card, /onProfChanged: follow\(\)/);
    assert.match(card, /if \(!typed \|\| stored\) reset\(\);/);
    assert.equal(require("../lib/netprofile.js").blank("u").v4.method !== undefined, true);
});

test("Settings rail scrolls to the page that is open (S4#5)", () => {
    assert.match(read("modules/settings/SettingsWindow.qml"), /onCurrentChanged: Qt\.callLater\(reveal\)/);
});

test("rows of choices wrap inside their card (S4#6)", () => {
    assert.match(read("modules/settings/ChipFlow.qml"), /Flow \{/);
    assert.match(read("modules/settings/ChipPicker.qml"), /ChipFlow \{/);
    assert.match(read("modules/settings/pages/NetworkPage.qml"), /ChipFlow \{/);
});

test("labels that say the state wrap to two lines instead of being cut (S4#11)", () => {
    const net = read("modules/network/NetworkPopup.qml");
    assert.match(net.slice(net.indexOf("text: win.coreTitle")), /^text: win\.coreTitle\s+font\.weight: Font\.DemiBold\s+wrapMode: Text\.Wrap\s+maximumLineCount: 2/);
    assert.match(read("modules/syspanel/QuickToggle.qml"), /wrapMode: Text\.Wrap/);
});

test("AI: Stop ends the command itself, not only the outer shell, and the output so far comes back (B2)", { skip: process.platform !== "linux" }, async () => {
    const A = require("../lib/ai.js"), P = require("../lib/proc.js");
    const { spawn } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "aistop-"));
    try {
        const f = path.join(d, "ticks");
        const a = P.guarded(A.runArgv('echo first; while :; do echo x >> "' + f + '"; sleep 0.1; done', 60));
        const child = spawn(a[0], a.slice(1), { stdio: ["ignore", "pipe", "ignore"] });
        let out = ""; child.stdout.on("data", b => { out += b; });
        const ended = new Promise(r => child.on("exit", code => r(code)));
        await new Promise(r => setTimeout(r, 600));
        const s = A.stopArgv(child.pid);
        assert.equal(spawnSync(s[0], s.slice(1)).status, 0);
        await ended;
        await new Promise(r => setTimeout(r, 300));
        const n = fs.readFileSync(f, "utf8").length;
        await new Promise(r => setTimeout(r, 600));
        assert.equal(fs.readFileSync(f, "utf8").length, n, "the command kept writing after Stop");
        assert.match(out, /^first/, "the output before Stop is kept");
        assert.equal(A.stopArgv(0), null);
        assert.equal(A.stopArgv(1), null);
        assert.match(read("services/Ai.qml"), /const a = A\.stopArgv\(runs\[key\]\?\.pid \?\? 0\);\s*if \(a\) \{ setRun\(key, \{ stopped: true \}\); Quickshell\.execDetached\(a\); \}/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
