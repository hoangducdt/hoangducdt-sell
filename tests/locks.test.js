const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/locks.js");

test("ledPaths: each keyboard's capslock / numlock LED", () => {
    assert.deepEqual(L.ledPaths("/sys/class/leds/input2::capslock/brightness\n/sys/class/leds/input2::numlock/brightness\n\n"),
        [{ key: "caps", path: "/sys/class/leds/input2::capslock/brightness" }, { key: "num", path: "/sys/class/leds/input2::numlock/brightness" }]);
    assert.deepEqual(L.ledPaths(""), []);
});

test("state: on when any keyboard's LED is on", () => {
    assert.deepEqual(L.state([{ key: "caps", text: "0\n" }, { key: "caps", text: "1\n" }, { key: "num", text: "0" }]), { caps: true, num: false, scroll: false });
    assert.deepEqual(L.state([]), { caps: false, num: false, scroll: false });
    assert.deepEqual(L.state([{ key: "scroll", text: "1" }]), { caps: false, num: false, scroll: true });
});

test("Locks reads the LEDs in-process: no shell loop (audit R5#3)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Locks.qml"), "utf8");
    assert.doesNotMatch(src, /while :/);
    assert.match(src, /running: root\.wanted/);
});

// The kernel sets the lock LEDs on every keyboard together: one file per key is enough (6 reads
// every 400 ms were half the shell's debug log).
test("onePerKey: the first LED of each key", () => {
    const p = [{ key: "caps", path: "a" }, { key: "num", path: "b" }, { key: "caps", path: "c" }, { key: "num", path: "d" }, { key: "caps", path: "e" }];
    assert.deepEqual(L.onePerKey(p), [{ key: "caps", path: "a" }, { key: "num", path: "b" }]);
    assert.deepEqual(L.onePerKey([]), []);
});

test("Locks reads one LED per key", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../services/Locks.qml", "utf8");
    assert.match(s, /L\.onePerKey\(L\.ledPaths\(text\)\)/);
});

// audit 6 R5#P2: the 400 ms LED poll was ~85 % of the shell's idle wakeups. The LEDs change on a key
// press: fast just after input, slow once nothing has been typed for a few seconds (the first key
// press ends the idle state at once, so the fast poll is back before the LED is read).
test("pollInterval: 400 ms after input, slow when idle", () => {
    const L = require("../lib/locks.js");
    assert.equal(L.pollInterval(false), 400);
    assert.ok(L.pollInterval(true) >= 4000);
    assert.ok(L.INPUT_IDLE_S > 0 && L.INPUT_IDLE_S <= 10);
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Locks.qml"), "utf8");
    assert.match(q, /interval: L\.pollInterval\(/);
});

// the bar's lock-keys chip (modules/bar/LockKeys.qml) shows Scroll Lock too
test("ledPaths: scrolllock is read too (the bar's lock-keys chip)", () => {
    assert.deepEqual(L.ledPaths("/sys/class/leds/input2::scrolllock/brightness\n/sys/class/leds/input2::kana/brightness\n"),
        [{ key: "scroll", path: "/sys/class/leds/input2::scrolllock/brightness" }]);
    const s = require("node:fs").readFileSync(__dirname + "/../services/Locks.qml", "utf8");
    assert.match(s, /::scrolllock\/brightness/);
});
test("lock-keys chip: the three keys in order, each with its on state", () => {
    assert.deepEqual(L.chipKeys({ num: true, caps: false, scroll: true }),
        [{ key: "num", label: "1", on: true }, { key: "caps", label: "A", on: false }, { key: "scroll", label: "S", on: true }]);
    assert.equal(L.chipKeys({}).every(k => k.on === false), true);
});
