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

test("Tab goes round inside an open dialog and never reaches the buttons behind it", () => {
    const window = {}, dialog = { parent: window }, a = { parent: dialog }, b = { parent: dialog }, behind = { parent: window };
    const ring = [dialog, a, b, behind];
    ring.forEach((x, i) => x.nextItemInFocusChain = () => ring[(i + 1) % ring.length]);
    assert.deepEqual(F.stops(dialog), [a, b]);
    assert.equal(F.turn([a, b], b), a);
    assert.equal(F.turn([a, b], a), b);
    assert.equal(F.turn([], a), null);
    assert.ok(F.inside(b, dialog) && !F.inside(behind, dialog));
    dialog.children = [{ isFocusFence: true, visible: true }];
    assert.ok(F.fenced(a) && !F.fenced(behind));
    for (const f of ["files/ClashDialog", "edit/CloseDialog", "files/ArchiveDialog", "files/NameDialog", "files/PackDialog", "files/ShareDialog", "files/SecretDialog", "pdf/PdfCard", "get/GetTorrent"])
        assert.match(read(`modules/apps/${f}.qml`), /FocusFence \{\}/, f);
});

test("the name-clash and close dialogs let Tab through, and their tick boxes take Space", () => {
    for (const f of ["files/ClashDialog", "edit/CloseDialog"]) assert.match(read(`modules/apps/${f}.qml`), /Key_Tab \|\| e\.key === Qt\.Key_Backtab\) \{ e\.accepted = false; return; \}/, f);
    assert.match(read("modules/apps/files/ClashTick.qml"), /StateLayer \{[^}]*Accessible\.CheckBox/);
});

test("the file list has the keyboard as soon as the window opens, and Tab comes back to it", () => {
    const v = read("modules/apps/files/EntryView.qml"), w = read("modules/apps/files/FilesWindow.qml");
    assert.match(v, /activeFocusOnTab: root\.grid\n/);
    assert.match(v, /activeFocusOnTab: !root\.grid\n/);
    assert.match(w, /home: \(\) => \{ if \(!win\.modal\) view\.focusView\(\); \}/);
    assert.match(w, /Component\.onCompleted: Qt\.callLater\(\(\) => \{\s*const held = keeper\.held;[\s\S]{0,120}view\.focusView\(\)/);
});

test("every tick box and choice says whether it is on", () => {
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".qml") ? [path.join(d, e.name)] : []);
    for (const f of walk(path.join(__dirname, "../modules")))
        for (const l of fs.readFileSync(f, "utf8").split("\n"))
            if (/\brole: Accessible\.(CheckBox|RadioButton)/.test(l)) assert.match(l, /\bchecked: /, `${path.basename(f)}: ${l.trim()}`);
});

test("the keyboard landing on a row inside a list behind an open dialog counts as Tab having left the dialog", () => {
    const window = {}, list = { parent: window, activeFocusOnTab: true }, row = { parent: list, activeFocusOnTab: false }, plain = { parent: window };
    assert.ok(F.tabbed(list) && F.tabbed(row));
    assert.ok(!F.tabbed(plain) && !F.tabbed(null));
    assert.match(read("components/FocusFence.qml"), /FocusView\.tabbed\(held\)/);
});

test("Escape closes a dialog from any of its buttons, not only from its text field", () => {
    for (const f of ["files/ArchiveDialog", "files/NameDialog", "files/PackDialog", "files/SecretDialog"]) assert.match(read(`modules/apps/${f}.qml`), /\n {4}Keys\.onEscapePressed: close\(\)\n/, f);
    assert.match(read("modules/apps/files/ShareDialog.qml"), /\n {4}Keys\.onEscapePressed: if \(!root\.sending\) hide\(\)\n/);
    assert.match(read("modules/apps/pdf/PdfCard.qml"), /\n {4}Keys\.onEscapePressed: closed\(\)\n/);
});

test("a new file or folder lands in the folder that was open when its name was asked for", () => {
    const w = read("modules/apps/files/FilesWindow.qml");
    for (const f of ["newFile", "newFolder"]) assert.match(w, new RegExp(`function ${f}\\(\\): void \\{ renaming = ""; namingIn = here;`), f);
    assert.match(w, /fileJobs\.touch\(win\.namingIn, name\); else fileJobs\.mkdir\(win\.namingIn, name\)/);
});

test("every window with a dialog locks what lies behind it while the dialog is open", () => {
    const apps = path.join(__dirname, "../modules/apps");
    const files = fs.readdirSync(apps, { withFileTypes: true }).filter(e => e.isDirectory()).flatMap(e => fs.readdirSync(path.join(apps, e.name)).filter(f => f.endsWith(".qml")).map(f => path.join(apps, e.name, f)));
    const text = new Map(files.map(f => [path.basename(f, ".qml"), fs.readFileSync(f, "utf8")]));
    const dialogs = new Set([...text].filter(([, s]) => /^ {4}FocusFence \{\}$/m.test(s)).map(([n]) => n).concat("KeyDialog"));
    for (const [n, s] of text) { const root = /^([A-Z]\w+) \{$/m.exec(s); if (root && dialogs.has(root[1])) dialogs.add(n); }
    let seen = 0;
    for (const [n, s] of text) {
        if (!/^FloatingWindow \{/m.test(s) || ![...dialogs].some(d => new RegExp(`^\\s+${d} \\{`, "m").test(s))) continue;
        seen++;
        assert.match(s, /^ {4}readonly property bool modal: /m, n);
        assert.match(s, /^\s+enabled: !win\.modal$/m, n);
    }
    assert.ok(seen >= 5, String(seen));
    assert.match(text.get("FilesWindow"), /id: jobPane\n\s+enabled: !win\.modal\n/, "the copy cards, with their Stop buttons, sit outside the locked part");
});

test("an opening dialog takes the keyboard even when it has no text field, and the PDF window's own keys wait for it", () => {
    assert.match(read("components/FocusFence.qml"), /onVisibleChanged: if \(visible\) Qt\.callLater\(keep\)/);
    assert.match(read("modules/apps/pdf/PdfWindow.qml"), /if \(win\.modal\) \{ if \(ctrl && \(k === Qt\.Key_W \|\| k === Qt\.Key_Q\)\) \{ win\.leave\(\); e\.accepted = true; \} return; \}/);
});

test("the disk dialogs act on the disk and partition they were opened for, not on whatever is selected later", () => {
    const d = read("modules/apps/disks/DisksDialogs.qml");
    assert.match(d, /function show\(m: string, b: var, v: var, more: var\): void \{[\s\S]{0,80}block = b; view = v; drive = v \? v\.drive : null;/);
    assert.match(d, /helper\.ask\(w\.op, mode === "power" \|\| mode === "newImage" \? null : block,/);
    assert.ok(!/\bwin\./.test(d));
});
