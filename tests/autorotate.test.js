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
