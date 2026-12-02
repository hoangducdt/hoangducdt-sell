const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/osd.js");

test("imLabel: fcitx5's tray tooltip → the input method's name", () => {
    assert.equal(O.imLabel("Keyboard - English (US)"), "English (US)");
    assert.equal(O.imLabel("Keyboard - Vietnamese"), "Vietnamese");
    assert.equal(O.imLabel("Lotus"), "Lotus");
    assert.equal(O.imLabel("  Unikey "), "Unikey");
    assert.equal(O.imLabel(""), "");
    assert.equal(O.imLabel(undefined), "");
    assert.equal(O.imLabel("Input Method"), "");          // no text field focused: fcitx5's generic title
});

test("imChanged: only a real switch pops the OSD (not startup, not the tray going away)", () => {
    assert.equal(O.imChanged("", "Keyboard - English (US)"), false);     // first value
    assert.equal(O.imChanged("Keyboard - English (US)", "Lotus"), true);
    assert.equal(O.imChanged("Lotus", "Lotus"), false);
    assert.equal(O.imChanged("Lotus", ""), false);                         // fcitx5 quit
    assert.equal(O.imChanged("Keyboard - English (US)", "Input Method"), false);   // focus left the text field
    assert.equal(O.imChanged("Input Method", "Lotus"), false);             // (never remembered as the last one)
});
