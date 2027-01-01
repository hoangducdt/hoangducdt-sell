const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const F = require("../lib/focusview.js");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("the view moves only as far as needed to show the button that has the keyboard", () => {
    assert.equal(F.shift(100, 30, 0, 400, 1000, 12), 0);
    assert.equal(F.shift(500, 30, 0, 400, 1000, 12), 142);
    assert.equal(F.shift(100, 30, 300, 400, 1000, 12), 88);
    assert.equal(F.shift(0, 30, 300, 400, 1000, 12), 0);
    assert.equal(F.shift(980, 30, 0, 400, 1000, 12), 600);
    assert.equal(F.shift(50, 900, 120, 400, 1000, 12), 120);
});

test("a button without its own name is read out by the text shown on it", () => {
    const font = {};
    const row = { children: [{ text: "wifi", icon: "wifi", font, children: [] }, { children: [{ text: "Mạng", font }, { text: "ẩn", font, visible: false }, { text: "Đã nối", font }] }] };
    assert.equal(F.textOf(row, 3), "Mạng, Đã nối");
    assert.equal(F.textOf(null, 3), "");
});

test("the shared button answers Enter and Space, and keeps them from window shortcuts", () => {
    const s = read("components/StateLayer.qml");
    assert.match(s, /activeFocusOnTab: tabStop && !disabled/);
    assert.match(s, /Keys\.onShortcutOverride: e => e\.accepted = isPress\(e\)/);
    assert.match(s, /if \(!e\.isAutoRepeat\) press\(/);
    assert.match(s, /visible: root\.activeFocus/);
    assert.match(s, /Accessible\.onPressAction: press\(/);
});

test("rows moved through with the arrow keys are not Tab stops", () => {
    for (const f of ["modules/launcher/ResultItem.qml", "modules/launcher/EmojiGrid.qml", "modules/osk/OskPanel.qml", "modules/apps/files/EntryView.qml", "modules/session/SessionMenu.qml", "components/BarChip.qml"]) {
        const s = read(f);
        assert.equal((s.match(/StateLayer \{/g) || []).length, (s.match(/StateLayer \{\s*tabStop: false/g) || []).length, f);
    }
});

test("no plain Tab, Enter or Space shortcut takes the key away from the buttons of a window", () => {
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".qml") ? [path.join(d, e.name)] : []);
    for (const f of walk(path.join(__dirname, "..", "modules"))) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /sequences?: \[?"(Tab|Backtab)"/, f);
});

test("windows give the keyboard back when the focused button goes away", () => {
    for (const f of ["components/DrawerWindow.qml", "modules/settings/SettingsWindow.qml", "modules/apps/files/FilesWindow.qml", "modules/apps/edit/EditorWindow.qml", "modules/apps/get/GetWindow.qml", "modules/apps/pdf/PdfWindow.qml", "modules/apps/play/PlayerWindow.qml", "modules/apps/view/ViewerWindow.qml", "modules/apps/disks/DisksWindow.qml", "modules/apps/share/ShareWindow.qml"])
        assert.match(read(f), /FocusKeeper \{/, f);
});

test("on the lock screen Tab stays in the password box", () => {
    assert.match(read("modules/lock/LockSurface.qml"), /Keys\.onTabPressed: \{\}\n\s*Keys\.onBacktabPressed: \{\}/);
});
