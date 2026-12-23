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
    assert.match(q, /id: cleaner\s+onExited: \{ if \(root\.cleaning\.length\) Qt\.callLater\(root\.cleanNext\); else ClipCrypt\.save\(\); \}/);
});

test("clipboard: no text of an entry is in a command's arguments (S2#7)", () => {
    const C = require("../lib/clipboard.js");
    assert.equal(C.idOnly("12\tmy password"), "12\t");
    for (const f of ["services/Clipboard.qml", "modules/launcher/Launcher.qml"])
        for (const l of read(f).split("\n")) if (/cliphist (decode|delete)/.test(l) && /"\$1"/.test(l)) assert.ok(/idOnly\(/.test(l) || /"sh", line\]/.test(l) && read(f).includes("pinDecoder.line = C.idOnly"), f + ": " + l.trim());
});
