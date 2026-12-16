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
    const d = G.parseDevices(PROC);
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
