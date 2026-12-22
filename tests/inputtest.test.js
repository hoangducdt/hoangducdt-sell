const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require("../lib/inputtest.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("the board: 104 keys, each code once, none overlapping, all inside", () => {
    assert.equal(T.KEYS.length, 104);
    assert.equal(new Set(T.KEYS.map(k => k.code)).size, 104);
    for (const a of T.KEYS) {
        assert.ok(a.x + a.w <= T.WIDTH && a.y + a.h <= T.HEIGHT, a.label);
        for (const b of T.KEYS) assert.ok(a === b || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, a.label + " / " + b.label);
    }
});

test("names: evdev codes from xkb ones, media keys, unknown by number", () => {
    assert.equal(T.keyName(T.evdev(24)), "Q");
    assert.equal(T.keyName(T.evdev(133)), "Super");
    assert.equal(T.keyName(113), "Mute");
    assert.equal(T.keyName(999), "#999");
    assert.equal(T.evdev(0), 0);
});

test("step: held together, the most at once, counted once per press", () => {
    let s = T.step(T.STATE0, 30, true, 0);
    s = T.step(s, 31, true, 10);
    s = T.step(s, 31, true, 20);
    assert.deepEqual([s.held, s.most, s.count, s.last], [[30, 31], 2, { 30: 1, 31: 1 }, 31]);
    s = T.step(s, 30, false, 500);
    assert.deepEqual([s.held, s.most], [[31], 2]);
    assert.deepEqual(T.letGo(s).held, []);
    assert.equal(T.step(s, 5, false, 600), s);
    assert.deepEqual(T.STATE0.held, []);
});

test("bounce: the same key again within 40 ms of its release", () => {
    let s = T.STATE0;
    for (const [id, down, t] of [[30, true, 0], [30, false, 50], [30, true, 80], [30, false, 120], [30, true, 200]]) s = T.step(s, id, down, t);
    assert.deepEqual(s.bounce, { 30: 1 });
    assert.equal(T.bounces(s, k => T.keyName(Number(k))), "A ×1");
});

test("keys off the board are listed apart, keys on it are counted", () => {
    const s = T.step(T.step(T.STATE0, 113, true, 0), 30, true, 0);
    assert.deepEqual(T.others(s), [113]);
    assert.equal(T.boardSeen(s), 1);
});

test("wheel: notches each way, parts of a notch too", () => {
    assert.deepEqual(T.wheel(T.wheel(T.WHEEL0, 0, 120), -60, -240), { up: 1, down: 2, left: 0, right: 0.5 });
});

test("the keyboard test ends when it loses the focus or is hidden, and only then holds back shortcuts", () => {
    const k = src("modules/settings/KeyboardTester.qml");
    assert.match(k, /onActiveFocusChanged: if \(!activeFocus && root\.on\) root\.stop\(\)/);
    assert.match(k, /onVisibleChanged: if \(!visible\) stop\(\)/);
    assert.match(k, /enabled: root\.on && root\.aloneWanted/);
});
