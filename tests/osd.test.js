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

// 6.50: OSD for toggles — touchpad, power profile, Do not disturb, workspace, keep-awake, airplane mode
test("toggleInfo: icon, label (Vietnamese, I18n.tr'd in QML), value, on", () => {
    assert.deepEqual(O.toggleInfo("touchpad", true), { icon: "touchpad_mouse", label: "Touchpad", value: "Tắt", on: false });
    assert.deepEqual(O.toggleInfo("touchpad", false), { icon: "touchpad_mouse", label: "Touchpad", value: "Bật", on: true });
    assert.deepEqual(O.toggleInfo("dnd", true), { icon: "do_not_disturb_on", label: "Không làm phiền", value: "Bật", on: true });
    assert.deepEqual(O.toggleInfo("caffeine", false), { icon: "coffee", label: "Giữ màn hình sáng", value: "Tắt", on: false });
    assert.deepEqual(O.toggleInfo("airplane", true), { icon: "airplanemode_active", label: "Chế độ máy bay", value: "Bật", on: true });
    assert.deepEqual(O.toggleInfo("airplane", false).icon, "airplanemode_inactive");
    assert.deepEqual(O.toggleInfo("power", "performance"), { icon: "speed", label: "Chế độ nguồn", value: "Hiệu năng", on: true });
    assert.equal(O.toggleInfo("power", "power-saver").value, "Tiết kiệm pin");
    assert.equal(O.toggleInfo("power", "").value, "");
    assert.deepEqual(O.toggleInfo("workspace", { idx: 3, name: "web" }), { icon: "view_carousel", label: "Workspace", value: "3 · web", on: true });
    assert.equal(O.toggleInfo("workspace", { idx: 2, name: null }).value, "2");
    assert.equal(O.toggleInfo("nope", 1), null);
});

test("toggles: osd.toggles merged over the defaults (workspace off unless asked)", () => {
    assert.deepEqual(O.toggles(null), { touchpad: true, power: true, dnd: true, workspace: false, caffeine: true, airplane: true });
    assert.equal(O.toggles({ workspace: true, dnd: false }).workspace, true);
    assert.equal(O.toggles({ workspace: true, dnd: false }).dnd, false);
    assert.equal(O.toggles({ dnd: "yes" }).dnd, true, "only real booleans count");
});
