const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("Events, Sounds and Theme follow the content of what they read, not each Config.set (audit 7)", () => {
    const ev = read("services/Events.qml");
    assert.match(ev, /readonly property string dirsKey: JSON\.stringify\(Ics\.expandDirs\(/);
    assert.match(ev, /readonly property var dirs: JSON\.parse\(dirsKey\)/);
    assert.match(ev, /onDirsKeyChanged:/);
    assert.doesNotMatch(ev, /onDirsChanged:/);
    const so = read("services/Sounds.qml");
    assert.match(so, /readonly property string customKey: JSON\.stringify\(Config\.get\("sounds\.custom"/);
    assert.match(so, /onCustomKeyChanged: drop\(\)/);
    assert.doesNotMatch(so, /onCustomChanged:/);
    const th = read("theme/Theme.qml");
    assert.match(th, /readonly property string colorsKey: JSON\.stringify\(paletteFor\(mode\)\)/);
    assert.match(th, /readonly property var colors: JSON\.parse\(colorsKey\)/);
    assert.match(th, /readonly property var deskColors: light \? JSON\.parse\(deskKey\) : colors/);
});

test("Events.ensure(): works before the folder list is there (start-up order)", () => {
    const ev = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services/Events.qml"), "utf8");
    const body = /function ensure\(\): void \{([\s\S]*?)\n {4}\}/.exec(ev)[1];
    const run = dirsKey => {
        const reader = { running: false };
        new Function("reader", "dirsKey", "dirs", "readAt", "Proc", "Ics", "localEvents", "syncIfDue", body)(reader, dirsKey, undefined, 0, { run: a => a }, { readArgv: d => d }, [], () => {});
        return reader;
    };
    assert.equal(run("").running, false);
    assert.equal(run("[]").running, false);
    assert.deepEqual(run('["/a"]'), { running: true, command: ["/a"] });
});

test("EdgeHints: the model follows a bool, not Config.get itself", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/edgehints/EdgeHints.qml"), "utf8");
    assert.match(s, /readonly property bool on: Config\.get\("windows\.edgeHints", true\)/);
    assert.match(s, /model: root\.on \?/);
});

const { execSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);

const ALLOW = new Set([]);

test("no on…Changed handler on an object read from the config (watch a string key of it)", () => {
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const m of src.matchAll(/property\s+var\s+(\w+)\s*:\s*([^\n]*)/g)) {
            const [, name, expr] = m;
            if (!/\bConfig\.(get|forScreen|data|user)\b|\.options\b|\bwd\.|\brows\b|\bcells\b/.test(expr)) continue;
            const h = "on" + name[0].toUpperCase() + name.slice(1) + "Changed";
            if (new RegExp("\\b" + h + "\\s*:").test(src) && !ALLOW.has(f + ":" + name)) bad.push(f + ": " + name);
        }
    }
    assert.deepEqual(bad, []);
});

test("YearCalendar: a day grid is not rebuilt by an unrelated setting (audit 12 R5#2)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../components/YearCalendar.qml"), "utf8");
    assert.doesNotMatch(src, /model:[^\n]*Config\.get\(/);
});

test("no model built from live readings: every new number would rebuild its cells (4.38.1 R5#3)", () => {
    const bad = [];
    for (const f of files)
        for (const m of fs.readFileSync(path.join(root, f), "utf8").matchAll(/^\s*model:\s*(.*)$/gm))
            if (/SysInfo\.(readings|cpu|mem|gpu|net|disks|hw|perfHistory|fast\w+)\b/.test(m[1])) bad.push(f + ": " + m[1]);
    assert.deepEqual(bad, []);
    const s = read("modules/bar/BarSysmon.qml");
    assert.match(s, /model: JSON\.parse\(root\.itemsKey\)/);
    assert.match(s, /required property string modelData/);
    assert.match(s, /readonly property var reading: Sys\.resourceRead\(modelData, SysInfo\.readings\)/);
});
