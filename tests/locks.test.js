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

test("onePerKey: the first LED of each key", () => {
    const p = [{ key: "caps", path: "a" }, { key: "num", path: "b" }, { key: "caps", path: "c" }, { key: "num", path: "d" }, { key: "caps", path: "e" }];
    assert.deepEqual(L.onePerKey(p), [{ key: "caps", path: "a" }, { key: "num", path: "b" }]);
    assert.deepEqual(L.onePerKey([]), []);
});

test("Locks reads one LED per key", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../services/Locks.qml", "utf8");
    assert.match(s, /L\.onePerKey\(L\.ledPaths\(text\)\)/);
});

test("pollInterval: 400 ms after input, slow when idle", () => {
    const L = require("../lib/locks.js");
    assert.equal(L.pollInterval(false), 400);
    assert.ok(L.pollInterval(true) >= 4000);
    assert.ok(L.INPUT_IDLE_S > 0 && L.INPUT_IDLE_S <= 10);
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Locks.qml"), "utf8");
    assert.match(q, /interval: L\.pollInterval\(/);
});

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

const flick = [[1000, 65], [2404, 70], [3906, 43], [4179, 47], [6968, 57], [11973, 5], [11982, 72], [12056, 3], [12071, 3], [18597, 53]];
function play(led, until) {
    const out = [];
    let st = {}, t = 0;
    while (t < until) {
        const was = st.shown;
        st = L.settle(st, L.state([{ key: "num", text: led(t) }], st.seen), t);
        if (was && st.shown.num !== was.num) out.push([st.shown.num, t]);
        t += L.pollInterval(false, L.unsettled(st));
    }
    return out;
}

test("an input method's virtual keyboard blinks Num Lock for under 75 ms per word (niri#4950): never announced", () => {
    for (let shift = 0; shift < 460; shift += 7)
        assert.deepEqual(play(t => flick.some(([a, d]) => t + shift >= a && t + shift < a + d) ? "0" : "1", 20000), [], "shift " + shift);
});

test("a real Num Lock press is announced once, within a second, even while typing", () => {
    for (let shift = 0; shift < 460; shift += 7) {
        const got = play(t => t + shift >= 3000 || flick.some(([a, d]) => t + shift >= a && t + shift < a + d) ? "0" : "1", 20000);
        assert.deepEqual(got.map(x => x[0]), [false]);
        assert.ok(got[0][1] + shift - 3000 < 1000, String(got));
    }
});

test("an LED that could not be read keeps its last state", () => {
    assert.equal(L.state([{ key: "num", text: "" }], { num: true }).num, true);
    assert.equal(L.state([{ key: "num", text: "" }, { key: "num", text: "0" }], { num: true }).num, false);
    assert.equal(L.state([{ key: "num", text: "" }]).num, false);
});

test("Locks shows only settled states", () => {
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Locks.qml"), "utf8");
    assert.match(q, /L\.settle\(/);
    assert.match(q, /interval: L\.pollInterval\(inputIdle\.isIdle, L\.unsettled\(root\.track\)\)/);
});
