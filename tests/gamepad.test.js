// 6.119: gamepads (lib/gamepad.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/gamepad.js");

const PROC = `I: Bus=0003 Vendor=04b4 Product=2412 Version=0111
N: Name="Flydigi Flydigi VADER4"
P: Phys=usb-0000:0a:00.3-1/input0
S: Sysfs=/devices/pci0000:00/input/input19
U: Uniq=
H: Handlers=event19 js0 
B: PROP=0
B: EV=20000b
B: KEY=7cdb000000000000 0 0 0 0
B: ABS=3003f

I: Bus=0003 Vendor=1234 Product=5678 Version=0111
N: Name="  2.4G Wireless Keyboard"
H: Handlers=sysrq kbd leds event12 js1 
B: KEY=1000000000007 ff9f207ac14057ff febeffdfffefffff fffffffffffffffe

I: Bus=0005 Vendor=054c Product=0ce6 Version=8100
N: Name="DualSense Wireless Controller"
U: Uniq=a0:b1:c2:d3:e4:f5
H: Handlers=event25 js2 
B: KEY=7fdb000000000000 0 0 0 0

N: Name="Mouse"
H: Handlers=mouse0 event3 
`;

test("hasGameButtons: a joystick / gamepad button bit in KEY=", () => {
    assert.equal(G.hasGameButtons("7cdb000000000000 0 0 0 0"), true);
    assert.equal(G.hasGameButtons("1000000000007 ff9f207ac14057ff febeffdfffefffff fffffffffffffffe"), false);
    assert.equal(G.hasGameButtons(""), false);
    assert.equal(G.hasGameButtons("ffff 0 0 0 0"), false);    // low bits of word 4 only (BTN_MISC…, not a pad)
    assert.equal(G.hasGameButtons(undefined), false);
});

test("parseDevices: only js devices with game buttons; name trimmed, nodes, uniq", () => {
    const d = G.parseDevices(PROC).map(({ name, js, event, uniq }) => ({ name, js, event, uniq }));   // (+ key, abs, vendor: 6.144.2)
    assert.deepEqual(d, [
        { name: "Flydigi Flydigi VADER4", js: "js0", event: "event19", uniq: "" },
        { name: "DualSense Wireless Controller", js: "js2", event: "event25", uniq: "a0:b1:c2:d3:e4:f5" }
    ]);
    assert.deepEqual(G.parseDevices(""), []);
    assert.deepEqual(G.parseDevices(null), []);
});

test("batteryOf: by name, else one pad with one battery; none → null", () => {
    const pads = G.parseDevices(PROC);
    const devs = [{ model: "DualSense Wireless Controller", level: 0.4, charging: false }];
    assert.deepEqual(G.batteryOf(pads[1], pads, devs), { level: 0.4, charging: false });
    assert.equal(G.batteryOf(pads[0], pads, devs), null);
    const one = [pads[0]];
    assert.deepEqual(G.batteryOf(one[0], one, [{ model: "Xbox Wireless Controller", level: 0.9, charging: true }]), { level: 0.9, charging: true });
    assert.equal(G.batteryOf(one[0], one, []), null);
    assert.equal(G.batteryOf(one[0], one, [{ model: "", level: 0.9 }, { model: "", level: 0.5 }]), null);
});

test("chip: the lowest battery as text, low under 15 %, a tooltip line per pad", () => {
    const T = s => s;
    assert.deepEqual(G.chip([], T), { shown: false, text: "", low: false, tip: "" });
    const c = G.chip([{ name: "A", battery: null }, { name: "B", battery: { level: 0.12, charging: false } }], T);
    assert.equal(c.shown, true);
    assert.equal(c.text, "12%");
    assert.equal(c.low, true);
    assert.equal(c.tip, "A\nB · 12%");
    const d = G.chip([{ name: "A", battery: { level: 0.5, charging: true } }], T);
    assert.equal(d.text, "50%");
    assert.equal(d.low, false);
    assert.equal(d.tip, "A · 50% · đang sạc");
    assert.equal(G.chip([{ name: "A", battery: null }], T).text, "");
});

// 6.119.2: button combos from /dev/input/jsN (od -An -v -tu1 -w8: time ×4, value ×2 LE, type, number)
test("parseEvent: button / axis / init events; broken lines → null", () => {
    assert.deepEqual(G.parseEvent("  12  34  56  78   1   0   1   7"), { kind: "button", init: false, number: 7, value: 1, time: 12 + 34 * 256 + 56 * 65536 + 78 * 16777216 });
    assert.deepEqual(G.parseEvent("0 0 0 0 0 0 1 3"), { kind: "button", init: false, number: 3, value: 0, time: 0 });
    assert.deepEqual(G.parseEvent("0 0 0 0 1 0 129 2"), { kind: "button", init: true, number: 2, value: 1, time: 0 });
    assert.deepEqual(G.parseEvent("0 0 0 0 1 128 2 5"), { kind: "axis", init: false, number: 5, value: -32767, time: 0 });
    assert.equal(G.parseEvent("0 0 0 1 0 1"), null);
    assert.equal(G.parseEvent("a b c d e f g h"), null);
    assert.equal(G.parseEvent(""), null);
});

test("press: the buttons held, sorted; axes ignored", () => {
    let h = G.press([], { kind: "button", number: 7, value: 1 });
    h = G.press(h, { kind: "button", number: 6, value: 1 });
    assert.deepEqual(h, [6, 7]);
    assert.deepEqual(G.press(h, { kind: "axis", number: 2, value: 3000 }), [6, 7]);
    assert.deepEqual(G.press(h, { kind: "button", number: 7, value: 0 }), [6]);
    assert.deepEqual(G.press(h, { kind: "button", number: 6, value: 1 }), [6, 7]);
    assert.deepEqual(G.press(null, null), []);
});

test("fired: once when a combo becomes complete, in any order, not again while held; the biggest wins", () => {
    const b = [{ buttons: [6, 7], action: "desk" }, { buttons: [8], action: "hud" }, { buttons: [7], action: "mic" }];
    assert.deepEqual(G.fired([], [6], b), []);
    assert.deepEqual(G.fired([6], [6, 7], b).map(x => x.action), ["desk"]);   // [7] is inside [6,7]: only the combo
    assert.deepEqual(G.fired([6, 7], [6, 7], b), []);
    assert.deepEqual(G.fired([], [7], b).map(x => x.action), ["mic"]);
    assert.deepEqual(G.fired([6, 7], [6, 7, 8], b).map(x => x.action), ["hud"]);
    assert.deepEqual(G.fired([], [8], null), []);
});

test("cleanBindings: 1–3 distinct buttons, a known action, no duplicate combo", () => {
    const c = G.cleanBindings([{ buttons: [7, 6, 6], action: "desk" }, { buttons: [], action: "hud" }, { buttons: [1, 2, 3, 4], action: "hud" },
                               { buttons: [2], action: "rm -rf" }, { buttons: [6, 7], action: "mic" }, { buttons: [-1], action: "hud" }, null]);
    assert.deepEqual(c, [{ buttons: [6, 7], action: "desk" }]);
    assert.deepEqual(G.cleanBindings("x"), []);
    assert.ok(G.ACTIONS.includes("desk") && G.ACTIONS.includes("screenshot"));
});

test("recordStep: the biggest set held until everything is let go", () => {
    let r = G.recordStep({ max: [], done: false }, [6]);
    r = G.recordStep(r, [6, 7]);
    r = G.recordStep(r, [7]);
    assert.deepEqual(r, { max: [6, 7], done: false });
    r = G.recordStep(r, []);
    assert.deepEqual(r, { max: [6, 7], done: true });
    assert.deepEqual(G.recordStep({ max: [], done: false }, []), { max: [], done: false });   // nothing pressed yet
    assert.deepEqual(G.recordStep({ max: [], done: false }, [1, 2, 3, 4]).max, [1, 2, 3]);    // at most 3
});
