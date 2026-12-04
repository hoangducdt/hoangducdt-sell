const test = require("node:test");
const assert = require("node:assert/strict");
const Ddc = require("../lib/ddc.js");

test("backlights: a laptop panel's backlight is a display, on the internal output (audit R3#5)", () => {
    const D = require("../lib/ddc.js");
    const outs = JSON.stringify({ "eDP-1": { name: "eDP-1", make: "BOE", model: "0x0A1B" }, "DP-2": { name: "DP-2", make: "Dell", model: "U2720Q" } });
    assert.deepEqual(D.backlights("intel_backlight 19200 9600\n", outs), [{ output: "eDP-1", bus: -1, model: "BOE 0x0A1B", backlight: "intel_backlight", value: 50 }]);
    assert.deepEqual(D.backlights("", outs), []);
    assert.deepEqual(D.backlights("amdgpu_bl0 255 255\n", "{}"), [{ output: "", bus: -1, model: "amdgpu_bl0", backlight: "amdgpu_bl0", value: 100 }]);
});

// audit 3 R3#3: unplugged screen → its slider must go at once (writes to a gone bus did nothing);
// a newly plugged one comes from re-running `ddcutil detect` (Brightness.qml, on screensChanged).
test("connected: only displays on a plugged-in output (none known yet: all)", () => {
    const d = [{ output: "DP-1", bus: 3 }, { output: "DP-3", bus: 5 }, { output: "eDP-1", bus: -1, backlight: "x" }];
    assert.deepEqual(Ddc.connected(d, ["DP-1", "eDP-1"]).map(x => x.output), ["DP-1", "eDP-1"]);
    assert.deepEqual(Ddc.connected(d, []).map(x => x.output), ["DP-1", "DP-3", "eDP-1"]);
    assert.deepEqual(Ddc.connected([], ["DP-1"]), []);
});
