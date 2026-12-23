const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { qml, runQml } = require("./lib/qmlbox.js");
const root = path.join(__dirname, "..");

test("SaveTimer: leaving the page before the timer fires saves what is waiting, once; nothing waiting saves nothing (audit 13 S1#20)", { skip: !qml && "no qml6 here" }, () => {
    const r = runQml({
        copy: ["components/SaveTimer.qml"],
        files: {
            "words.js": "function shout(t) { return t.toUpperCase(); }\n",
            "Page.qml": `import QtQuick
import "words.js" as W
Item {
    id: page
    property string model: ""
    property var store
    function edit(t) { model = t; later.restart(); }
    SaveTimer { id: later; interval: 700; onTriggered: { const text = W.shout(page.model); page.store(text); } }
}`
        },
        main: `import QtQuick
import QtQuick.Window
Window {
    id: w
    property var saved: []
    Loader { id: l; source: "Page.qml"; onLoaded: item.store = t => w.saved.push(t) }
    Timer { property int step: 0; interval: 60; running: true; repeat: true
        onTriggered: { step++;
            if (step === 1) { l.item.edit("a"); l.item.edit("ab"); l.active = false; }
            else if (step === 2) l.active = true;
            else if (step === 3) l.active = false;
            else if (step === 4) { console.log("LOG " + JSON.stringify(w.saved)); Qt.quit(); } } }
}`
    });
    assert.deepEqual(r.log, ["AB"], r.out);
    assert.doesNotMatch(r.out, /Error/);
});

test("Settings: every delayed save is a SaveTimer (audit 13 S1#20)", () => {
    const dir = path.join(root, "modules/settings"), bad = [];
    for (const f of fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".qml"))) {
        const s = fs.readFileSync(path.join(dir, f), "utf8");
        for (const m of s.matchAll(/(?<!Save)\bTimer\s*\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\}/g))
            if (/Config\.set\(|\.edit\(|\bput\(|setSchedule\(/.test(m[0])) bad.push(f + ": " + m[0].slice(0, 60));
    }
    assert.deepEqual(bad, []);
});
