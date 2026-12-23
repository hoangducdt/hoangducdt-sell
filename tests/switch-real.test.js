const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { qml, runQml } = require("./lib/qmlbox.js");
const root = path.join(__dirname, "..");

test("StyledSwitch: a refused command puts the switch back to the real state; a plain switch keeps the user's position (audit 13 S1#19)", { skip: !qml && "no qml6 here" }, () => {
    const r = runQml({
        copy: ["components/StyledSwitch.qml"],
        files: { "StyledRect.qml": "import QtQuick\nRectangle {}\n", "Anim.qml": "import QtQuick\nNumberAnimation { property string kind }\n" },
        singletons: { "theme/Theme": "property var rounding: ({ full: 9 })\nproperty var colors: ({ m3primary: \"red\", m3surfaceContainerHighest: \"red\", m3outline: \"red\", m3onPrimary: \"red\" })\nfunction tint(c) { return c; }",
            "services/Sounds": "function play(n) {}" },
        main: `import QtQuick
import QtQuick.Window
Window {
    id: w
    visible: true
    property bool service: false
    property bool obeys: false
    property var log: []
    property var asked: []
    StyledSwitch { id: s; real: w.service; onToggled: { w.asked.push(checked); if (w.obeys) w.service = checked; } }
    StyledSwitch { id: p; checked: false }
    function click(x) { x.toggle(); x.toggled(); }
    Timer { id: t; property int step: 0; interval: 50; running: true; repeat: true
        onTriggered: { step++;
            if (step === 1) { click(s); click(p); }
            else if (step === 2) { w.log.push(s.checked, p.checked); w.obeys = true; click(s); }
            else if (step === 3) { w.log.push(s.checked); w.service = false; }
            else { w.log.push(s.checked); console.log("LOG " + JSON.stringify([w.asked, w.log])); Qt.quit(); } } }
}`
    });
    assert.ok(r.log, r.out);
    assert.deepEqual(r.log, [[true, true], [false, true, true, false]], r.out);
});

test("switches of services that can refuse are tied to the real state (audit 13 S1#19)", () => {
    const has = (f, s) => assert.ok(fs.readFileSync(path.join(root, f), "utf8").includes("real: " + s), f + ": " + s);
    has("modules/settings/pages/SystemPage.qml", "SysTime.ntp");
    for (const s of ["AiUsage.claudeHooked", "OllamaLocal.active", "OllamaLocal.enabled"]) has("modules/settings/pages/AiPage.qml", s);
    has("modules/syspanel/SystemPanel.qml", "Hotspot.active");
});
