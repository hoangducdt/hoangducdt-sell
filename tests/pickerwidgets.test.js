// The wallpaper picker has a button to edit the desktop widgets, on the screen the picker is on
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("wallpaper picker: 'Chỉnh widget' closes the picker and edits the widgets of its screen", () => {
    const s = fs.readFileSync(path.join(__dirname, "../modules/wallpaper/WallpaperPicker.qml"), "utf8");
    const m = s.match(/Chip \{\s*text: I18n\.tr\("Chỉnh widget"\)[^\n]*\n\s*onClicked: ([^\n]*)/);
    assert.ok(m, "no 'Chỉnh widget' chip");
    // the screen is taken before close() (closing moves the picker's pinned screen)
    assert.match(m[1], /const out = win\.editScreen; win\.close\(\); Widgets\.startEdit\(out\)/);
    // one picked target screen → that one, else the screen the picker is shown on
    assert.match(s, /readonly property string editScreen: targets\.length === 1 \? targets\[0\] : \(pinnedOutput \|\| focusedOutput\)/);
});

// The usage widget's cells: the Repeater's model is the row's own (stable) list of ids; a model
// computed from SysInfo's values was a new array every 2 s — every ring, bar and graph was destroyed
// and built again (qs 9 % CPU on a still screen).
test("UsageWidget: cells are not rebuilt when the numbers change", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../modules/widgets/UsageWidget.qml", "utf8");
    const inner = s.slice(s.indexOf("id: rowL"));
    assert.match(inner, /Repeater \{\s*model: rowL\.modelData/);
    assert.doesNotMatch(s, /model: rowL\.cells/);
});
