// 6.65 (found making the snippet editor): a Repeater whose model is a config list rebuilds every row when
// one field is saved (the list is a new array), so the field clicked next was destroyed before it was
// typed in — the text was lost (checked in nested niri: custom module labels, snippet names). List
// editors with text fields take the count as their model and read their entry by index.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const EDITORS = [
    ["modules/settings/pages/LauncherPage.qml", "Snippets.list"],
    ["modules/settings/pages/BarPage.qml", "page.custom"],
    ["modules/settings/pages/BarPage.qml", "page.actMenu"],
    ["modules/settings/pages/InputPage.qml", "page.kbRules"]
];

test("list editors with text fields use a count model, not the list (6.65)", () => {
    for (const [f, list] of EDITORS) {
        const s = read(f);
        const esc = list.replace(/\./g, "\\.");
        assert.doesNotMatch(s, new RegExp("model: (?:[^\\n]*\\? )?" + esc + "(?: : \\[\\])?\\s*$", "m"), f + ": model is " + list);
        assert.match(s, new RegExp("model: [^\\n]*" + esc + "\\.length"), f + ": model is " + list + ".length");
        assert.match(s, new RegExp("readonly property var modelData: " + esc + "\\[index\\]"), f + ": rows read " + list + "[index]");
    }
});
