const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
function qmlFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d =>
        d.isDirectory() ? qmlFiles(path.join(dir, d.name)) : d.name.endsWith(".qml") ? [path.join(dir, d.name)] : []);
}

const BUILTIN = new Set(["visible", "enabled", "checked", "focus", "expanded", "open", "running", "fullscreen"]);

test("a property toggled with `x.p = !x.p` is declared as a property in the same file", () => {
    const missing = [];
    for (const f of ["modules", "components", "services"].flatMap(d => qmlFiles(path.join(root, d)))) {
        const src = fs.readFileSync(f, "utf8");
        for (const m of src.matchAll(/\b(\w+)\.(\w+)\s*=\s*!\s*\1\.\2\b/g)) {
            const p = m[2];
            if (!new RegExp(`\\bid:\\s*${m[1]}\\b`).test(src) || BUILTIN.has(p)) continue;
            if (!new RegExp(`property\\s+\\w+\\s+${p}\\b`).test(src)) missing.push(`${path.relative(root, f)}: ${m[0]}`);
        }
    }
    assert.deepEqual(missing, []);
});

test("system panel: an unknown page name opens the main page, not an empty card", () => {
    const src = fs.readFileSync(path.join(root, "modules/syspanel/SystemPanel.qml"), "utf8");
    const m = src.match(/readonly property var pages: (\[[^\]]*\])/);
    assert.ok(m, "a list of the panel's pages");
    const pages = JSON.parse(m[1]);
    for (const p of ["main", "notifs", "recordings", "hotspot"]) assert.ok(pages.includes(p), p);
    for (const p of pages) assert.ok(src.includes(`win.page === "${p}"`) && new RegExp(`visible: win\\.page === "${p}"`).test(src), p + " has content");
    assert.match(fs.readFileSync(path.join(root, "services/ShellState.qml"), "utf8"), /if \(page === "wifi" \|\| page === "bluetooth"\) \{ openNetwork\(page\); return; \}/);
    assert.match(src, /win\.pages\.includes\([^)]*\)\s*\?[^:]*:\s*"main"/);
});

test("setting rows: controls under the text fill the width; the colour-export chips wrap", () => {
    const row = fs.readFileSync(path.join(root, "modules/settings/SettingRow.qml"), "utf8");
    assert.match(row, /id: slot[\s\S]*?Layout\.fillWidth: root\.stacked/);
    const app = fs.readFileSync(path.join(root, "modules/settings/pages/AppearancePage.qml"), "utf8");
    assert.match(app, /Flow \{[^}]*Layout\.fillWidth: true[\s\S]*?appearance\.export\./);
});
