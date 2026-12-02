const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/locks.js");

test("ledPaths: each keyboard's capslock / numlock LED", () => {
    assert.deepEqual(L.ledPaths("/sys/class/leds/input2::capslock/brightness\n/sys/class/leds/input2::numlock/brightness\n\n"),
        [{ key: "caps", path: "/sys/class/leds/input2::capslock/brightness" }, { key: "num", path: "/sys/class/leds/input2::numlock/brightness" }]);
    assert.deepEqual(L.ledPaths(""), []);
});

test("state: on when any keyboard's LED is on", () => {
    assert.deepEqual(L.state([{ key: "caps", text: "0\n" }, { key: "caps", text: "1\n" }, { key: "num", text: "0" }]), { caps: true, num: false });
    assert.deepEqual(L.state([]), { caps: false, num: false });
});

test("Locks reads the LEDs in-process: no shell loop (audit R5#3)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Locks.qml"), "utf8");
    assert.doesNotMatch(src, /while :/);
    assert.match(src, /running: root\.wanted/);
});
