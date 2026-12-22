const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const G = require("../lib/gamepad.js");
const root = path.join(__dirname, "..");
const S = path.join(root, "scripts/pad-read.py");
const py = (expr) => {
    const r = spawnSync("python3", ["-Ic", `
import importlib.util, json, sys
sys.dont_write_bytecode = True
s = importlib.util.spec_from_file_location("p", sys.argv[1]); p = importlib.util.module_from_spec(s); s.loader.exec_module(p)
print(json.dumps(${expr}))`, S], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
};

test("pad-read: buttons numbered in the order the tester's jsMap expects", () => {
    const keys = [0x100, 0x120, 0x130, 0x131, 0x220];
    assert.deepEqual(py(`p.button_order([30] + ${JSON.stringify(keys)})`), G.jsMap(keys, [], "054c").buttons);
});

test("pad-read: axes scaled as joydev does, with the flat zone as 0", () => {
    assert.deepEqual(py("[p.scale(v, -32768, 32767, 128) for v in (32767, 10922, 100, 0, -128, -32768)]"), [32767, 10878, 0, 0, 0, -32767]);
    assert.deepEqual(py("[p.scale(v, 0, 255, 0) for v in (0, 85, 255)]"), [-32767, -10837, 32767]);
    assert.deepEqual(py("[p.scale(v, -1, 1, 0) for v in (-1, 0, 1)]"), [-32767, 0, 32767]);
});

test("pad-read: takes the pad only at rest, so nobody is left with a button held or a stick tilted", () => {
    const xinput = "3: 0, 4: 0, 2: -32767, 5: -32767";
    assert.deepEqual(py(`[p.at_rest(set(), {0: 900, ${xinput}}), p.at_rest({304}, {}), p.at_rest(set(), {0: -20000}), p.at_rest(set(), {3: 0, 4: 0, 2: 20000, 5: -32767})]`),
        [true, false, false, false]);
    assert.equal(py("p.at_rest(set(), {3: 0, 4: 0, 2: 258, 5: -32767})"), false, "a half-pressed trigger (audit 12 R1#14)");
    assert.equal(py("p.at_rest(set(), {0: 0, 1: 0, 2: 0, 5: 0, 9: -32767, 10: -32767})"), true, "gas / brake triggers over Bluetooth, the right stick on Z / RZ");
    assert.equal(py("p.at_rest(set(), {0: 0, 1: 0, 2: -20000, 5: 0, 9: -32767, 10: -32767})"), false, "that right stick tilted");
});

test("pad-read: a line is what lib/gamepad.js parseEvent reads", () => {
    assert.deepEqual(G.parseEvent(py("p.js_line(1000, -32767, 2, 5)")), { kind: "axis", init: false, number: 5, value: -32767, time: 1000 });
    assert.deepEqual(G.parseEvent(py("p.js_line(2**32 + 7, 1, 0x81, 3)")), { kind: "button", init: true, number: 3, value: 1, time: 7 });
    assert.equal(G.parseEvent("grabbed"), null);
});

test("pad-read: refuses anything but /dev/input/eventN", () => {
    for (const p of ["/dev/input/js0", "/etc/passwd", "/dev/input/event1/../../sda", "/dev/input/event"])
        assert.equal(spawnSync("python3", ["-I", S, p]).status, 2, p);
});

test("pad-read: the pad is the tester's alone, end to end on a virtual pad", { skip: process.env.SELL_UINPUT ? false : "SELL_UINPUT=1 to run (makes a virtual pad)" }, () => {
    const r = spawnSync("python3", ["-I", path.join(root, "dev/pad-virtual.py")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("the tester gives the pad back to a combo being recorded, a game and couch mode; combos do not run meanwhile", () => {
    const t = fs.readFileSync(path.join(root, "modules/settings/GamepadTester.qml"), "utf8");
    const able = /property bool aloneAble: (.*)/.exec(t)[1];
    for (const c of ["visible", "aloneWanted", "!Gamepads.recording", "!Couch.open", "!Couch.gameFocused"]) assert.ok(able.includes(c), c);
    assert.match(fs.readFileSync(path.join(root, "services/Gamepads.qml"), "utf8"), /property bool listening: .*!testing/);
});

test("readDirect: the pads Steam reads past the kernel's input layer", () => {
    assert.deepEqual(["054c", "057e", "28de", "045e", ""].map(G.readDirect), [true, true, true, false, false]);
});
