// 6.52.2: auto-rotation from iio-sensor-proxy's monitor-sensor + the rotation lock.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/autorotate.js");

test("parseLine: sensor present / absent, orientation changes, noise", () => {
    assert.deepEqual(A.parseLine("=== Has accelerometer (orientation: normal, tilt: vertical)"), { sensor: true, orientation: "normal" });
    assert.deepEqual(A.parseLine("=== No accelerometer"), { sensor: false });
    assert.deepEqual(A.parseLine("    Accelerometer orientation changed: left-up"), { orientation: "left-up" });
    assert.equal(A.parseLine("    Waiting for iio-sensor-proxy to appear"), null);
    assert.equal(A.parseLine("    Light changed: 12.0 (lux)"), null);
});

test("transform: orientation → niri output transform (counter-clockwise); undefined → none", () => {
    assert.equal(A.transform("normal"), "normal");
    assert.equal(A.transform("left-up"), "90");
    assert.equal(A.transform("bottom-up"), "180");
    assert.equal(A.transform("right-up"), "270");
    assert.equal(A.transform("undefined"), null);
});

test("builtin: the laptop / tablet panel among the outputs", () => {
    assert.equal(A.builtin(["HDMI-A-1", "eDP-1"]), "eDP-1");
    assert.equal(A.builtin(["DSI-1"]), "DSI-1");
    assert.equal(A.builtin(["DP-1", "HDMI-A-1"]), "");
});

test("plan: locked or no panel → nothing; else the niri command", () => {
    assert.deepEqual(A.plan("left-up", ["eDP-1"], false), ["niri", "msg", "output", "eDP-1", "transform", "90"]);
    assert.equal(A.plan("left-up", ["eDP-1"], true), null);
    assert.equal(A.plan("left-up", ["DP-1"], false), null);
    assert.equal(A.plan("undefined", ["eDP-1"], false), null);
});

// audit 10 R3#6: the first line of monitor-sensor ("Has accelerometer (orientation: normal)") turned the
// built-in panel back to normal at start-up — over a transform the person set in niri — and any laptop
// with an accelerometer in its lid rotated, not only 2-in-1s.
test("the first reading is not applied; only a change of orientation is", () => {
    assert.equal(A.plan("normal", ["eDP-1"], false, true), null);
    assert.deepEqual(A.plan("left-up", ["eDP-1"], false, false), ["niri", "msg", "output", "eDP-1", "transform", "90"]);
});
test("only a tablet / convertible / detachable or a device with a tablet-mode switch rotates", () => {
    const sw = 'I: Bus=0019 Vendor=0000 Product=0000 Version=0000\nN: Name="Intel HID switches"\nB: EV=21\nB: SW=2\n\nI: Bus=0011\nN: Name="AT keyboard"\nB: EV=120013\n';
    const lidOnly = 'N: Name="Lid Switch"\nB: EV=21\nB: SW=1\n';
    assert.equal(A.rotatable("10", lidOnly), false, "a notebook with a lid switch only");
    assert.equal(A.rotatable("10", sw), true, "SW_TABLET_MODE");
    for (const c of ["30", "31", "32\n"]) assert.equal(A.rotatable(c, ""), true, "chassis " + c);
    assert.equal(A.rotatable("3", ""), false, "a desktop");
    assert.equal(A.rotatable("", ""), false);
    assert.equal(A.rotatable("10", 'B: SW=10002\n'), true, "a wider mask with bit 1");
});
