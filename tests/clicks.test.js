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
    for (const f of ["components/IconButton.qml", "modules/bar/ChipAction.qml"]) assert.match(read(f), /if \(root\.confirm === "" \|\| ask\.press\(\)\) root\.clicked\(m?\);/, f);
    assert.match(read("components/ConfirmChip.qml"), /onClicked: if \(!needed \|\| ask\.press\(\)\) confirmed\(\)/);
    for (const [f, call] of [["modules/settings/pages/NetworkPage.qml", "Network.forget("], ["modules/settings/pages/NetworkPage.qml", "modelData.forget()"], ["modules/settings/GameSessionHistory.qml", "GameSessions.forget("],
        ["modules/syspanel/NotificationHistory.qml", "onClicked: Notifs.clear()"], ["modules/settings/FirewallSection.qml", 'sec.go("del"'], ["modules/settings/SoftwareSection.qml", "Software.removeFlatpak("], ["modules/settings/GameProfileCard.qml", "GameProfiles.set(card.key, null)"]]) {
        const line = read(f).split("\n").find(l => l.includes("IconButton") && l.includes(call));
        assert.ok(line && /confirm: I18n\.tr\(/.test(line), f + ": " + call);
    }
    assert.match(read("services/Alarms.qml"), /Undo\.push\(I18n\.tr\("Đã xoá báo thức %1"\)/);
    assert.match(read("services/Ai.qml"), /Undo\.push\(I18n\.tr\("Đã xoá cuộc trò chuyện “%1”"\)/);
});
test("the bin beside Stop asks twice before it throws a recording away", () => {
    assert.match(read("modules/bar/RecordIndicator.qml"), /confirm: I18n\.tr\([^\n]*\n\s*subject: Recorder\.lastFile\n\s*onClicked: Recorder\.discard\(\)/);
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
test("every link into Settings names a page that exists, in code and in the texts that send people there", () => {
    const pages = [...read("modules/settings/SettingsWindow.qml").matchAll(/\{ label: "([^"]+)", icon: "[^"]+", comp: \w+ \}/g)].map(m => m[1]);
    const files = ["modules", "components", "services"].flatMap(qml).concat("shell.qml"), bad = [];
    for (const f of files) for (const m of read(f).matchAll(/settingsPage = "([^"]+?)(?: › [^"]*)?"/g)) if (!pages.includes(m[1])) bad.push(f + ": " + m[1]);
    for (const f of files.concat("lib/nextsteps.js", "lib/onedrivesell.js")) for (const m of read(f).matchAll(/(Steam \()?Cài đặt → ([^→"]+)/g))
        if (!m[1] && !pages.some(p => m[2].trim().startsWith(p))) bad.push(f + ": " + m[2].trim());
    assert.deepEqual(bad, []);
});
test("a double click never counts as the answer to 'press again'", () => {
    const A = require("../lib/asktwice.js");
    const one = A.press({ on: false, at: 0 }, 1000);
    assert.deepEqual(one, { on: true, at: 1000, go: false });
    assert.equal(A.press(one, 1200).go, false);
    assert.equal(A.press(A.press(one, 1200), 1499).go, false);
    assert.deepEqual(A.press(one, 1500), { on: false, at: 0, go: true });
    const q = read("components/AskTwice.qml");
    assert.match(q, /onShownChanged: on = false\n\s*onSubjectChanged: on = false/);
});
