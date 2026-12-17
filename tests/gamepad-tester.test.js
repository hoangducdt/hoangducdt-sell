// 6.144.2: the gamepad tester (lib/gamepad.js) — which js button / axis is which control
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/gamepad.js");

// an Xbox 360 pad (xpad): KEY / ABS bitmaps as in /proc/bus/input/devices
const XPAD = `I: Bus=0003 Vendor=045e Product=028e Version=0114
N: Name="Microsoft X-Box 360 pad"
H: Handlers=event19 js0
B: KEY=7cdb000000000000 0 0 0 0
B: ABS=3003f
B: FF=107030000 0
`;

test("bits: a /proc bitmap (64-bit words, lowest last) → the set bit numbers", () => {
    assert.deepEqual(G.bits("3003f"), [0, 1, 2, 3, 4, 5, 16, 17]);
    assert.deepEqual(G.bits("1 0"), [64]);
    assert.deepEqual(G.bits(""), []);
    assert.deepEqual(G.bits("zz"), []);
    const k = G.bits("7cdb000000000000 0 0 0 0");
    assert.deepEqual(k, [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13a, 0x13b, 0x13c, 0x13d, 0x13e]);
});

test("parseDevices keeps the bitmaps and the vendor (for the tester)", () => {
    const [p] = G.parseDevices(XPAD);
    assert.equal(p.vendor, "045e");
    assert.equal(p.key, "7cdb000000000000 0 0 0 0");
    assert.equal(p.abs, "3003f");
    assert.equal(p.rumble, true);                 // 6.144.3: FF_RUMBLE (0x50) in B: FF=
    assert.equal(G.parseDevices(XPAD.replace(/B: FF=.*\n/, ""))[0].rumble, false);
});

test("jsMap: joydev's order — buttons from BTN_JOYSTICK up, then BTN_MISC…; axes by code", () => {
    const m = G.jsMap(G.bits("7cdb000000000000 0 0 0 0"), G.bits("3003f"), "054c");   // (Sony: codes as they are)
    assert.deepEqual(m.buttons.map(c => G.CONTROL[c]), ["south", "east", "north", "west", "lb", "rb", "select", "start", "mode", "l3", "r3"]);
    assert.deepEqual(m.axes.map(c => G.AXIS[c]), ["lx", "ly", "lt", "rx", "ry", "rt", "hatx", "haty"]);
    // a joystick with BTN_TRIGGER (0x120) and BTN_0 (0x100): 0x120 first
    const j = G.jsMap([0x100, 0x120, 0x121], []);
    assert.deepEqual(j.buttons, [0x120, 0x121, 0x100]);
    // keys below BTN_MISC never reach js
    assert.deepEqual(G.jsMap([30, 0x130], []).buttons, [0x130]);
});

test("faceLabels: by vendor — Xbox letters, PlayStation shapes, Nintendo letters swapped", () => {
    assert.deepEqual(G.faceLabels("045e"), { south: "A", east: "B", north: "Y", west: "X" });
    assert.deepEqual(G.faceLabels("054c"), { south: "✕", east: "○", north: "△", west: "□" });
    assert.deepEqual(G.faceLabels("057e"), { south: "B", east: "A", north: "X", west: "Y" });
    assert.deepEqual(G.faceLabels(""), G.faceLabels("045e"));
});

test("testerStep: js events → controls held, sticks −1…1, triggers 0…1, unknown buttons kept by number", () => {
    const map = G.jsMap(G.bits("7cdb000000000000 0 0 0 0"), G.bits("3003f"));
    let s = G.TESTER0;
    s = G.testerStep(s, { kind: "button", number: 0, value: 1 }, map);
    assert.equal(s.held.south, true);
    s = G.testerStep(s, { kind: "button", number: 0, value: 0 }, map);
    assert.equal(s.held.south, false);
    s = G.testerStep(s, { kind: "axis", number: 0, value: 32767 }, map);
    assert.equal(s.axes.lx, 1);
    s = G.testerStep(s, { kind: "axis", number: 1, value: -32767 }, map);
    assert.equal(s.axes.ly, -1);
    s = G.testerStep(s, { kind: "axis", number: 2, value: -32767 }, map);   // trigger at rest
    assert.equal(s.axes.lt, 0);
    s = G.testerStep(s, { kind: "axis", number: 5, value: 32767 }, map);    // pressed fully
    assert.equal(s.axes.rt, 1);
    s = G.testerStep(s, { kind: "axis", number: 6, value: -32767 }, map);   // d-pad left
    assert.equal(s.axes.hatx, -1);
    s = G.testerStep(s, { kind: "button", number: 20, value: 1 }, map);     // not in the map
    assert.deepEqual(s.extra, [20]);
    s = G.testerStep(s, { kind: "button", number: 20, value: 0 }, map);
    assert.deepEqual(s.extra, []);
    assert.deepEqual(G.TESTER0.held, {}, "the start state is not changed");
    assert.equal(G.testerStep(s, null, map), s);
});

test("dpad: from the hat axes or from d-pad buttons", () => {
    assert.deepEqual(G.dpad({ held: {}, axes: { hatx: -1, haty: 1 } }), { up: false, down: true, left: true, right: false });
    assert.deepEqual(G.dpad({ held: { dup: true }, axes: {} }), { up: true, down: false, left: false, right: false });
});

// Xbox-style drivers (xpad, xpadneo, hid-microsoft…) send the X button (left) as BTN_X = 0x133, which the kernel
// also names BTN_NORTH, and Y (top) as BTN_Y = BTN_WEST: by position they are swapped. Sony / Nintendo drivers
// send the positions (2026-12-17: X showed as Y on an X-Box 360 pad).
test("jsMap: an Xbox-style pad's X / Y by position; Sony / Nintendo as they are", () => {
    const keys = G.bits("7cdb000000000000 0 0 0 0");
    const names = v => G.jsMap(keys, [], v).buttons.slice(0, 4).map(c => G.CONTROL[c]);
    assert.deepEqual(names("045e"), ["south", "east", "west", "north"]);
    assert.deepEqual(names(""), ["south", "east", "west", "north"]);
    assert.deepEqual(names("054c"), ["south", "east", "north", "west"]);
    assert.deepEqual(names("057e"), ["south", "east", "north", "west"]);
});

test("details: raw buttons / axes by js number with their names, the event time", () => {
    const map = G.jsMap(G.bits("7cdb000000000000 0 0 0 0"), G.bits("3003f"), "054c");
    const ev = G.parseEvent("16 39 0 0 255 127 2 3");
    assert.equal(ev.time, 16 + 39 * 256);
    let r = G.rawStep(G.RAW0, ev);
    r = G.rawStep(r, G.parseEvent("17 39 0 0 1 0 1 2"));
    assert.deepEqual(r, { buttons: { 2: 1 }, axes: { 3: 1 }, time: 17 + 39 * 256 });
    assert.deepEqual(G.rawStep(r, null), r);
    assert.equal(G.buttonName(map, 2), "north");
    assert.equal(G.axisName(map, 3), "rx");
    assert.equal(G.buttonName(map, 40), "");
});

test("circularity: farthest reach per 10°, error from the ideal circle, coverage", () => {
    assert.deepEqual(G.circleStats(null), { coverage: 0, error: -1 });
    let c = null;
    for (let d = 0; d < 360; d += 5) c = G.circleStep(c, Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180));
    let s = G.circleStats(c);
    assert.equal(s.coverage, 1);
    assert.ok(s.error < 0.01);
    c = G.circleStep(G.circleStep(null, 0.1, 0), 0.9, 0);   // (the centre is not counted)
    s = G.circleStats(c);
    assert.equal(s.coverage, 1 / G.BINS);
    assert.ok(Math.abs(s.error - 10) < 1e-9);
});

// 6.155.4: high-rate js events must be coalesced per frame (FrameAnimation) and never rebuild the
// info Repeater on every event (raw.time inside its model recreated 6 columns hundreds of times/s)
test("GamepadTester.qml: coalesces events on FrameAnimation and keeps info Repeater stable", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const src = fs.readFileSync(path.join(__dirname, "..", "modules", "settings", "GamepadTester.qml"), "utf8");
    assert.match(src, /FrameAnimation\s*\{/);
    assert.doesNotMatch(src, /model:[\s\S]{0,400}root\.raw\.time/);
});
