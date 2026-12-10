// Settings is a layer above the windows: a window it opens (a terminal for "Làm ngay" / update /
// restore, the config file in an editor) opened under it and was never seen — the button looked dead
// (found after the clean install 2026-12-05). What opens a window closes Settings first.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");

test("About: every command it runs in a window (runInTerminal) closes Settings first", () => {
    const s = read("modules/settings/pages/AboutPage.qml");
    const fn = /function runInTerminal\(cmd\)\s*\{([^}]*)\}/.exec(s);
    assert.ok(fn, "runInTerminal");
    assert.match(fn[1], /ShellState\.settingsOpen\s*=\s*false[\s\S]*execDetached/);
    // nothing in the page opens a window around it
    assert.equal((s.match(/execDetached/g) || []).length, 1);
});

test("Settings: 'Mở file' (the config in an editor) closes Settings first", () => {
    const s = read("modules/settings/SettingsWindow.qml");
    const line = s.split("\n").find(l => /xdg-open", Paths\.configFile/.test(l));
    assert.ok(line);
    assert.match(line, /ShellState\.settingsOpen\s*=\s*false;\s*Quickshell\.execDetached/);
});
