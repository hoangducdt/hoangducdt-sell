// Every bar/dock setting that Settings edits through a screen scope (ScreenScope get/put) or that is read
// per screen (Config.forScreen / setForScreen / screenHas) is really kept per screen (lib/screencfg.js
// PER_SCREEN), or its control is greyed out while one screen is picked (scope.editable("<key>")).
// Otherwise a change made "for this screen only" changes every screen (audit 10 R3#1).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const SC = require("../lib/screencfg.js");

const ROOT = path.join(__dirname, "..");
function qmlFiles(dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...qmlFiles(p));
        else if (e.name.endsWith(".qml")) out.push(p);
    }
    return out;
}

function uses() {
    const found = [];
    for (const f of ["modules", "services", "components"].flatMap(d => qmlFiles(path.join(ROOT, d)))) {
        const src = fs.readFileSync(f, "utf8");
        const rel = path.relative(ROOT, f);
        // the ScreenScope ids of this file and their section
        const scopes = {};
        for (const m of src.matchAll(/ScreenScope\s*\{[^}]*?\bid:\s*(\w+)[^}]*?section:\s*"(\w+)"/g)) scopes[m[1]] = m[2];
        for (const [id, section] of Object.entries(scopes))
            for (const m of src.matchAll(new RegExp("\\b" + id + "\\.(?:get|put)\\(\"([^\"]+)\"", "g")))
                found.push({ rel, section, key: m[1], editable: src.includes(id + ".editable(\"" + m[1] + "\")") });
        for (const m of src.matchAll(/Config\.(?:forScreen|setForScreen|screenHas)\("(\w+)",[^,]+,\s*"([^"]+)"/g))
            found.push({ rel, section: m[1], key: m[2], editable: false });
    }
    return found;
}

test("every scoped control key is per screen or uses editable()", () => {
    const all = uses();
    assert.ok(all.length > 50, "found the scoped keys (" + all.length + ")");
    const bad = all.filter(u => !SC.perScreen(u.section, u.key) && !u.editable)
        .map(u => u.rel + ": " + u.section + "." + u.key);
    assert.deepStrictEqual([...new Set(bad)], []);
});

test("the keys audit 10 found common are per screen now", () => {
    for (const k of ["media.lyrics", "island", "taskbar.scope", "taskbar.titles", "taskbar.maxWidth", "sysmon.graph",
                     "sysmon.thresholds", "workspaces.windowCount", "clock.zones"])
        assert.ok(SC.perScreen("bar", k), "bar." + k);
    for (const k of ["folders", "maxItems", "launcherButton", "trashButton"]) assert.ok(SC.perScreen("dock", k), "dock." + k);
    const user = SC.set({}, "bar", "DP-1", "media.lyrics", true);
    assert.equal(SC.get(user, "bar", "DP-3", "media.lyrics", false), false);
    assert.equal(SC.get(user, "bar", "DP-1", "media.lyrics", false), true);
});
