const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
function qml(dir) { return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? qml(dir + "/" + e.name) : e.name.endsWith(".qml") ? [dir + "/" + e.name] : []); }

test("a shared button reacts to the left button only, unless it says otherwise", () => {
    assert.match(read("components/StateLayer.qml"), /acceptedButtons: Qt\.LeftButton\n/);
    assert.match(read("components/BarChip.qml"), /property int buttons: Qt\.LeftButton\n/);
    assert.match(read("components/BarChip.qml"), /acceptedButtons: root\.buttons/);
});
function directHandlers(s) {
    const open = [], out = [], safe = b => /acceptedButtons: Qt\.LeftButton \| Qt\.RightButton \| Qt\.MiddleButton|onActivated: m => \{ if \(m\.button === Qt\.LeftButton\)/.test(b);
    for (const m of s.matchAll(/"(?:\\.|[^"\\])*"|(\w+)?\s*([{])|}/g)) {
        if (m[2]) {
            if (/(Handler|WheelStepper|SmoothWheel)$/.test(m[1] || "") && /^(MouseArea|StateLayer)$/.test(open[open.length - 1] || "")) out.push(s.slice(0, m.index).split("\n").length + (safe(s.slice(m.index, m.index + 400)) ? " ok" : ""));
            open.push(m[1] || "");
        } else if (m[0] === "}") open.pop();
    }
    return out;
}
test("no pointer handler sits right inside a click area: Qt then makes that area take every button", () => {
    assert.deepEqual(directHandlers("MouseArea {\n HoverHandler {} }"), ["2"]);
    assert.deepEqual(directHandlers("MouseArea { Item { HoverHandler {} } }"), []);
    assert.deepEqual(["modules", "components"].flatMap(qml).flatMap(f => directHandlers(read(f)).filter(n => !/ ok$/.test(n)).map(n => f + ":" + n)), []);
});
test("whoever asks which button was pressed also accepts that button", () => {
    for (const f of ["modules", "components"].flatMap(qml)) {
        const s = read(f);
        for (const b of ["RightButton", "MiddleButton"])
            if (new RegExp("\\.button === Qt\\." + b).test(s)) assert.match(s, new RegExp("(acceptedButtons|buttons): [^\\n]*Qt\\." + b), f + " never gets " + b);
    }
});
test("what cannot be brought back asks twice, the rest can be undone", () => {
    const b = read("components/IconButton.qml");
    assert.match(b, /if \(root\.confirm !== "" && !root\.armed\) \{ root\.armed = true; return; \}\n\s*root\.armed = false;\n\s*root\.clicked\(m\);/);
    for (const [f, call] of [["modules/settings/pages/NetworkPage.qml", "Network.forget("], ["modules/settings/pages/NetworkPage.qml", "modelData.forget()"], ["modules/settings/GameSessionHistory.qml", "GameSessions.forget("],
        ["modules/syspanel/NotificationHistory.qml", "onClicked: Notifs.clear()"], ["modules/settings/FirewallSection.qml", 'sec.go("del"'], ["modules/settings/SoftwareSection.qml", "Software.removeFlatpak("], ["modules/settings/GameProfileCard.qml", "GameProfiles.set(card.key, null)"]]) {
        const line = read(f).split("\n").find(l => l.includes("IconButton") && l.includes(call));
        assert.ok(line && /confirm: I18n\.tr\(/.test(line), f + ": " + call);
    }
    assert.match(read("services/Alarms.qml"), /Undo\.push\(I18n\.tr\("Đã xoá báo thức %1"\)/);
    assert.match(read("services/Ai.qml"), /Undo\.push\(I18n\.tr\("Đã xoá cuộc trò chuyện “%1”"\)/);
});
test("the bin beside Stop asks twice before it throws a recording away", () => {
    assert.match(read("modules/bar/RecordIndicator.qml"), /confirm: I18n\.tr\([^\n]*\n\s*onClicked: Recorder\.discard\(\)/);
    assert.match(read("modules/bar/ChipAction.qml"), /if \(root\.confirm !== "" && !root\.armed\) \{ root\.armed = true; return; \}/);
});
test("Enter in the name-clash box does what the highlighted button says", () => {
    const d = read("modules/apps/files/ClashDialog.qml");
    assert.match(d, /Key_Enter\) answered\(main, all\);/);
    assert.match(d, /text: root\.mainText; tone: "main"; onClicked: root\.answered\(root\.main, root\.all\)/);
    assert.match(d, /property string keep: ""/);
});
test("the settings search box stays above what scrolls", () => {
    const s = read("modules/settings/SettingsWindow.qml");
    assert.ok(s.indexOf("id: search\n") < s.indexOf("id: railFlick") && s.indexOf("id: search\n") > s.indexOf("id: railHead"));
});
test("no search result shows an unfilled %1", () => {
    assert.deepEqual(require("../scripts/gen-settings-index.js").build().filter(e => /%\d/.test(e.title + e.desc)), []);
});
test("media keys are shown by what they do, in every language", () => {
    const B = require("../lib/binds.js"), { DICT } = require("../lib/i18n.js");
    assert.equal(B.keyName("XF86AudioRaiseVolume"), "Tăng âm lượng");
    assert.equal(B.keyName("Mod"), "Mod");
    for (const v of Object.values(B.MEDIA_KEYS)) assert.ok(DICT[v] && DICT[v].length === 2, v);
    assert.match(read("modules/settings/BindRow.qml"), /I18n\.tr\(Binds\.keyName\(/);
});
