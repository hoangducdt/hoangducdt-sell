// audit 7 R5: any Config.set re-evaluates every binding that calls Config.get — a binding that builds a
// new array / object each time then "changes" though its content did not: Events read the .ics files
// again, Sounds dropped its loaded sounds, Theme.colors changed and ThemeExport ran ~6 + 2n processes.
// Those are keyed by their content now (a string property only signals when its text differs).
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

// remindMinutes is set before dirs while the singleton is being built: ensure() ran on an undefined list
// ("Cannot read property 'length' of undefined"); it reads the key itself, and dirsKey's own change calls it again
test("Events.ensure(): works before the folder list is there (start-up order)", () => {
    const ev = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services/Events.qml"), "utf8");
    const body = /function ensure\(\): void \{([\s\S]*?)\n    \}/.exec(ev)[1];
    const run = dirsKey => {
        const reader = { running: false };
        new Function("reader", "dirsKey", "dirs", "readAt", "Proc", "Ics", "localEvents", "syncIfDue", body)(reader, dirsKey, undefined, 0, { run: a => a }, { readArgv: d => d }, [], () => {});
        return reader;
    };
    assert.equal(run("").running, false);
    assert.equal(run("[]").running, false);
    assert.deepEqual(run('["/a"]'), { running: true, command: ["/a"] });
});

// audit 8 R5#F7: the edge hints' model, a list of new objects, was built again at every Config.set
test("EdgeHints: the model follows a bool, not Config.get itself", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/edgehints/EdgeHints.qml"), "utf8");
    assert.match(s, /readonly property bool on: Config\.get\("windows\.edgeHints", true\)/);
    assert.match(s, /model: root\.on \?/);
});
