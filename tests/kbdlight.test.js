// 5.47 keyboard backlight
const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../lib/kbdlight.js");

test("parse: the kbd_backlight leds with their max and level; others / junk / max 0 out", () => {
    assert.deepEqual(K.parse("tpacpi::kbd_backlight 2 1\ninput3::capslock 1 0\nasus::kbd_backlight 3 9\nx::kbd_backlight 0 0\n"),
        [{ name: "tpacpi::kbd_backlight", max: 2, cur: 1 }, { name: "asus::kbd_backlight", max: 3, cur: 3 }]);
    assert.deepEqual(K.parse(""), []);
});

test("stepLevel: one level a press, kept within 0…max; a fine-grained one steps a tenth", () => {
    assert.equal(K.stepLevel(1, 3, 1), 2);
    assert.equal(K.stepLevel(3, 3, 1), 3);
    assert.equal(K.stepLevel(0, 3, -1), 0);
    assert.equal(K.stepLevel(50, 100, 1), 60);
});

test("setArgv: brightnessctl on that device, the name an argument", () => {
    assert.deepEqual(K.setArgv("a::kbd_backlight", 2), ["brightnessctl", "-q", "-d", "a::kbd_backlight", "set", "2"]);
});
