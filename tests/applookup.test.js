// A desktop-entry rescan (Quickshell watches the data folders: ~/.local/share changes whenever GTK rewrites
// recently-used.xbel) destroys the old entry objects: a binding holding DesktopEntries.heuristicLookup(id) went to
// null and stayed so until something else re-evaluated it — the window chip of an app whose app_id is not its icon
// name (com.anthropic.Claude → claude-desktop) showed the generic icon for a while. Apps.lookup reads Apps.list,
// so its bindings re-run on every rescan and pick up the new entry.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
function qmlFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d =>
        d.isDirectory() ? qmlFiles(path.join(dir, d.name)) : d.name.endsWith(".qml") ? [path.join(dir, d.name)] : []);
}

test("Apps.lookup depends on Apps.list (re-runs after a rescan)", () => {
    const src = fs.readFileSync(path.join(root, "services/Apps.qml"), "utf8");
    const m = src.match(/function lookup\([^)]*\)[^{]*\{([^}]*)\}/);
    assert.ok(m, "Apps.lookup exists");
    assert.match(m[1], /\blist\b/);
    assert.match(m[1], /heuristicLookup/);
});

test("modules look desktop entries up through Apps.lookup, not DesktopEntries.heuristicLookup", () => {
    const bad = qmlFiles(path.join(root, "modules")).filter(f => fs.readFileSync(f, "utf8").includes("DesktopEntries.heuristicLookup("));
    assert.deepEqual(bad.map(f => path.relative(root, f)), []);
});
