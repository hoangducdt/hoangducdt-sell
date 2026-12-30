const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/rgb.js");

const LD = `0: Corsair Vengeance RGB RS DDR4
  Type:           DRAM
  Description:    Corsair DRAM RGB Device
  Version:        0.6.36
  Location:       I2C: SMBus PIIX4 adapter port 0 at 0b00 (/dev/i2c-1), address 0x58
  Modes: [Direct] Custom 'Color Shift' 'Color Pulse' 'Rainbow Wave' 'Color Wave' Visor Rain Marquee Rainbow Sequential
  Zones: 'Corsair DRAM'
  LEDs: 'Corsair DRAM LED 0' 'Corsair DRAM LED 1' 'Corsair DRAM LED 2'

1: Corsair Vengeance RGB RS DDR4
  Type:           DRAM
  Description:    Corsair DRAM RGB Device
  Location:       I2C: SMBus PIIX4 adapter port 0 at 0b00 (/dev/i2c-1), address 0x59
  Modes: Direct Custom [Rainbow]
  Zones: 'Corsair DRAM'
  LEDs: 'Corsair DRAM LED 0'

4: Some Board GAMING WIFI
  Type:           Motherboard
  Description:    ASUS Aura USB Mainboard Device
  Location:       HID: /dev/hidraw3
  Serial:         9876543210
  Modes: [Direct] Off Static Breathing Flashing 'Spectrum Cycle' 'Chase Fade'
  Zones: 'Aura Mainboard' 'Addressable RGB Header 1' 'Addressable RGB Header 2'
  LEDs: 'Aura Mainboard, LED 1' 'Aura Mainboard, RGB Header 1'

5: Razer Kraken V3 X
  Type:           Headset
  Location:       HID: /dev/hidraw11
  Serial:         AB12CD34
  Modes: [Wave] Direct
  Zones: Headset
  LEDs: Headset

6: Razer Mouse
  Type:           Mouse
  Location:       HID: /dev/hidraw7
  Serial:
  Modes: [Direct] Off Static 'Spectrum Cycle' Wave
  Zones: Logo 'Scroll Wheel' 'LED Strip'
  LEDs: Logo 'Scroll Wheel' 'LED Strip LED 1'
`;

test("words: bare and quoted names, the [current] one marked", () => {
    assert.deepEqual(R.words("[Direct] Custom 'Color Shift' Rain"),
        [{ name: "Direct", current: true }, { name: "Custom", current: false },
         { name: "Color Shift", current: false }, { name: "Rain", current: false }]);
    assert.deepEqual(R.words(""), []);
    assert.deepEqual(R.words("'Aura Mainboard, LED 1' Logo"), [{ name: "Aura Mainboard, LED 1", current: false }, { name: "Logo", current: false }]);
});

test("parseDevices: index, name, type, modes, current mode, zones, led count", () => {
    const d = R.parseDevices(LD);
    assert.equal(d.length, 5);
    assert.deepEqual(d.map(x => x.index), [0, 1, 4, 5, 6]);
    assert.equal(d[0].name, "Corsair Vengeance RGB RS DDR4");
    assert.equal(d[0].type, "DRAM");
    assert.equal(d[0].modes.length, 11);
    assert.equal(d[0].modes[2], "Color Shift");
    assert.equal(d[0].current, "Direct");
    assert.equal(d[1].current, "Rainbow");
    assert.deepEqual(d[2].zones, ["Aura Mainboard", "Addressable RGB Header 1", "Addressable RGB Header 2"]);
    assert.equal(d[2].leds, 2);
    assert.equal(d[3].current, "Wave");
});

test("parseDevices: garbage, empty, a header without fields", () => {
    assert.deepEqual(R.parseDevices(""), []);
    assert.deepEqual(R.parseDevices("Connection attempt failed\n"), []);
    assert.deepEqual(R.parseDevices(null), []);
    const d = R.parseDevices("3: Lonely\n");
    assert.equal(d.length, 1);
    assert.deepEqual(d[0].modes, []);
});

test("keys stay the same when the device numbers / hidraw nodes change", () => {
    const d = R.parseDevices(LD);
    const keys = d.map(x => x.key);
    assert.equal(new Set(keys).size, keys.length, "unique");
    assert.equal(keys[0], "Corsair Vengeance RGB RS DDR4|0x58");
    assert.equal(keys[1], "Corsair Vengeance RGB RS DDR4|0x59");
    assert.equal(keys[2], "Some Board GAMING WIFI|9876543210");
    assert.equal(keys[3], "Razer Kraken V3 X|AB12CD34");
    assert.equal(keys[4], "Razer Mouse|#1");
    const moved = R.parseDevices(LD.replace(/hidraw7/, "hidraw9").replace(/^6:/m, "9:"));
    assert.equal(moved[4].key, keys[4]);
});

test("kind: a mode name → the preview it gets", () => {
    assert.equal(R.kind("Off"), "off");
    assert.equal(R.kind("Static"), "static");
    assert.equal(R.kind("Direct"), "static");
    assert.equal(R.kind("Breathing"), "breathing");
    assert.equal(R.kind("Color Pulse"), "breathing");
    assert.equal(R.kind("Flashing"), "flashing");
    assert.equal(R.kind("Spectrum Cycle"), "spectrum");
    assert.equal(R.kind("Color Shift"), "spectrum");
    assert.equal(R.kind("Rainbow Wave"), "rainbow");
    assert.equal(R.kind("Rainbow"), "rainbow");
    assert.equal(R.kind("Wave"), "wave");
    assert.equal(R.kind("Chase Fade"), "chase");
    assert.equal(R.kind("Marquee"), "chase");
    assert.equal(R.kind("Visor"), "other");
});

test("usesColor: modes that take the colors given", () => {
    assert.equal(R.usesColor("Static"), true);
    assert.equal(R.usesColor("Breathing"), true);
    assert.equal(R.usesColor("Color Wave"), true);
    assert.equal(R.usesColor("Spectrum Cycle"), false);
    assert.equal(R.usesColor("Rainbow Wave"), false);
    assert.equal(R.usesColor("Off"), false);
});

test("hex: Qt / css colors → RRGGBB, anything else → ''", () => {
    assert.equal(R.hex("#00aaff"), "00AAFF");
    assert.equal(R.hex("#ff00aaff"), "00AAFF");
    assert.equal(R.hex("00aaff"), "00AAFF");
    assert.equal(R.hex("#0af"), "00AAFF");
    assert.equal(R.hex("red"), "");
    assert.equal(R.hex("; rm -rf /"), "");
    assert.equal(R.hex(undefined), "");
});

test("clean: a saved setting checked against the device (mode it has, colors, 0–100)", () => {
    const dev = R.parseDevices(LD)[2];
    assert.deepEqual(R.clean({ mode: "Breathing", colors: ["#ff0000", "nope", "00ff00"], brightness: 140, speed: -3 }, dev),
        { mode: "Breathing", colors: ["FF0000", "00FF00"], brightness: 100, speed: 0 });
    assert.equal(R.clean({ mode: "Disco" }, dev), null);
    assert.equal(R.clean(null, dev), null);
    assert.deepEqual(R.clean({ mode: "Static" }, dev), { mode: "Static", colors: [], brightness: 100, speed: 50 });
    assert.equal(R.clean({ mode: "Static", colors: Array(20).fill("#123456") }, dev).colors.length, 8);
});

const argvs = steps => steps && steps.map(x => x.argv);

test("applySteps: one openrgb client call for each device set, by its current number, so one device's error never keeps the others dark", () => {
    const devs = R.parseDevices(LD);
    const steps = R.applySteps(devs, {
        "Some Board GAMING WIFI|9876543210": { mode: "Breathing", colors: ["FF00AA"], brightness: 80, speed: 30 },
        "Razer Mouse|#1": { mode: "Spectrum Cycle", colors: ["FF00AA"], brightness: 100, speed: 50 },
        "gone|x": { mode: "Static", colors: ["FFFFFF"] },
    });
    assert.deepEqual(argvs(steps), [
        ["openrgb", "--nodetect", "-d", "4", "-m", "Breathing", "-c", "FF00AA", "-b", "80", "-s", "30"],
        ["openrgb", "--nodetect", "-d", "6", "-m", "Spectrum Cycle", "-b", "100", "-s", "50"]]);
    assert.deepEqual(steps.map(x => x.key), ["Some Board GAMING WIFI|9876543210", "Razer Mouse|#1"]);
    assert.deepEqual(steps.map(x => x.mode), ["Breathing", "Spectrum Cycle"]);
});

test("applySteps: nothing to set → null; a bad setting is skipped, not sent", () => {
    const devs = R.parseDevices(LD);
    assert.equal(R.applySteps(devs, {}), null);
    assert.equal(R.applySteps(devs, { "Razer Mouse|#1": { mode: "Disco" } }), null);
    assert.equal(R.applySteps([], { "Razer Mouse|#1": { mode: "Static" } }), null);
});

test("applySteps: the theme color replaces the colors of a mode that takes colors", () => {
    const devs = R.parseDevices(LD);
    const steps = R.applySteps(devs, {
        "Razer Mouse|#1": { mode: "Static", colors: ["FF0000"], brightness: 100, speed: 50 },
        "Some Board GAMING WIFI|9876543210": { mode: "Spectrum Cycle", colors: [], brightness: 100, speed: 50 },
    }, "#336699");
    assert.deepEqual(argvs(steps).map(a => a.slice(2)), [["-d", "4", "-m", "Spectrum Cycle", "-b", "100", "-s", "50"],
        ["-d", "6", "-m", "Static", "-c", "336699", "-b", "100", "-s", "50"]]);
});

test("applySteps: a mode that wants a set number of colors gets that many, once openrgb has said so (Corsair RAM Color Pulse wants 2)", () => {
    const devs = R.parseDevices(LD);
    const set = { "Some Board GAMING WIFI|9876543210": { mode: "Breathing", colors: ["FF00AA", "00FF00", "0000FF"], brightness: 100, speed: 50 } };
    const need = { [R.needKey("Some Board GAMING WIFI|9876543210", "Breathing")]: { min: 2, max: 2 } };
    assert.deepEqual(argvs(R.applySteps(devs, set, "", need))[0].slice(6, 8), ["-c", "FF00AA,00FF00"]);
    assert.deepEqual(argvs(R.applySteps(devs, set, "#336699", need))[0].slice(6, 8), ["-c", "336699,336699"]);
    const few = { [R.needKey("Some Board GAMING WIFI|9876543210", "Breathing")]: { min: 3, max: 4 } };
    assert.deepEqual(argvs(R.applySteps(devs, { "Some Board GAMING WIFI|9876543210": { mode: "Breathing", colors: ["FF00AA"] } }, "", few))[0].slice(6, 8), ["-c", "FF00AA,FF00AA,FF00AA"]);
});

test("colorRange: reads how many colors openrgb wants from its complaint", () => {
    assert.deepEqual(R.colorRange("Wrong number of colors specified for mode Color Pulse\nPlease provide between 2 and 2 colors\n"), { min: 2, max: 2 });
    assert.deepEqual(R.colorRange("Please provide between 1 and 7 colors"), { min: 1, max: 7 });
    assert.equal(R.colorRange("noise"), null);
    assert.equal(R.colorRange("Please provide between 0 and 0 colors"), null);
});

test("offSteps: every device to Off when it has it, else Static black, one call each so one refusal leaves no light on", () => {
    const devs = R.parseDevices(LD);
    const steps = R.offSteps(devs);
    for (const st of steps) assert.deepEqual(st.argv.slice(0, 2), ["openrgb", "--nodetect"]);
    assert.deepEqual(R.listArgv(), ["openrgb", "--nodetect", "-ld"]);
    const tails = steps.map(st => st.argv.slice(2).join(" "));
    assert.ok(tails.includes("-d 4 -m Off"), tails.join(" | "));
    assert.ok(tails.includes("-d 6 -m Off"));
    assert.ok(tails.includes("-d 0 -m Direct -c 000000"));
    assert.ok(tails.includes("-d 5 -m Direct -c 000000"));
    assert.ok(steps.every(st => st.key && st.mode));
    const d0 = devs.find(d => d.index === 0);
    const need = { [R.needKey(d0.key, "Direct")]: { min: 2, max: 2 } };
    assert.ok(R.offSteps(devs, need).map(st => st.argv.slice(2).join(" ")).includes("-d 0 -m Direct -c 000000,000000"));
    assert.equal(R.offSteps([]), null);
});

test("withCurrent: devices with no setting keep the mode they had when read (unlock after going dark)", () => {
    const devs = R.parseDevices(LD);
    const saved = { "Razer Mouse|#1": { mode: "Static", colors: ["FF0000"] }, "Razer Kraken V3 X|AB12CD34": { mode: "Disco" } };
    const s = R.withCurrent(devs, saved);
    assert.deepEqual(s["Razer Mouse|#1"], saved["Razer Mouse|#1"]);
    assert.deepEqual(s["Corsair Vengeance RGB RS DDR4|0x59"], { mode: "Rainbow" });
    assert.deepEqual(s["Razer Kraken V3 X|AB12CD34"], { mode: "Wave" });
    assert.equal(Object.keys(s).length, 5);
    assert.deepEqual(saved["Razer Kraken V3 X|AB12CD34"], { mode: "Disco" }, "saved not changed");
});

test("label: devices that share a name are numbered, the others keep theirs", () => {
    const devs = R.parseDevices(LD);
    assert.deepEqual(devs.map(d => R.label(d, devs)),
        ["Corsair Vengeance RGB RS DDR4 · 1", "Corsair Vengeance RGB RS DDR4 · 2", "Some Board GAMING WIFI", "Razer Kraken V3 X", "Razer Mouse"]);
    assert.equal(R.label(Object.assign({}, devs[1]), devs), "Corsair Vengeance RGB RS DDR4 · 2");
});

test("wantDark: lock screen (when asked) or sleep (when asked)", () => {
    assert.equal(R.wantDark({ locked: true, offOnLock: true }), true);
    assert.equal(R.wantDark({ locked: true, offOnLock: false }), false);
    assert.equal(R.wantDark({ asleep: true, offOnSleep: true }), true);
    assert.equal(R.wantDark({ asleep: true, offOnSleep: false, locked: true, offOnLock: false }), false);
    assert.equal(R.wantDark({}), false);
});

test("overAll: a game profile's effect on every device that has the mode or one like it (6.147)", () => {
    const devs = R.parseDevices(LD);
    const saved = { "Razer Kraken V3 X|AB12CD34": { mode: "Direct", colors: ["00FF00"] } };
    const s = R.overAll(devs, saved, { mode: "Static", colors: ["FF0000"] });
    const red = mode => ({ mode, colors: ["FF0000"], brightness: 100, speed: 50 });
    assert.deepEqual(s["Razer Mouse|#1"], red("Static"));
    assert.deepEqual(s["Some Board GAMING WIFI|9876543210"], red("Static"));
    assert.deepEqual(s["Razer Kraken V3 X|AB12CD34"], red("Direct"), "no Static: the same color through Direct");
    assert.deepEqual(s["Corsair Vengeance RGB RS DDR4|0x58"], red("Direct"), "the RAM: Direct too");
    assert.equal(R.overAll(devs, saved, null), saved);
});

const RAM = { key: "ram", modes: ["Direct", "Custom", "Color Shift", "Color Pulse", "Rainbow Wave", "Color Wave", "Visor", "Rain", "Marquee", "Rainbow", "Sequential"] };
const BOARD = { key: "board", modes: ["Direct", "Off", "Static", "Breathing", "Flashing", "Spectrum Cycle", "Rainbow", "Chase Fade", "Chase", "Spectrum Cycle Breathing", "Spectrum Cycle Wave"] };
const MOUSE = { key: "mouse", modes: ["Direct", "Off", "Static", "Spectrum Cycle", "Wave"] };
const HEADSET = { key: "headset", modes: ["Wave", "Direct"] };
test("forDevice: an effect a device names otherwise → its own name for it; one it has nothing like → null", () => {
    const rw = { mode: "Rainbow Wave", colors: [], brightness: 80, speed: 40 };
    assert.equal(R.forDevice(rw, RAM).mode, "Rainbow Wave");
    assert.equal(R.forDevice(rw, BOARD).mode, "Spectrum Cycle Wave");
    assert.equal(R.forDevice(rw, MOUSE).mode, "Wave");
    assert.equal(R.forDevice(rw, HEADSET).mode, "Wave");
    assert.equal(R.forDevice(rw, BOARD).brightness, 80);
    assert.equal(R.forDevice({ mode: "Breathing" }, RAM).mode, "Color Pulse");
    assert.equal(R.forDevice({ mode: "Spectrum Cycle" }, RAM).mode, "Color Shift");
    assert.equal(R.forDevice({ mode: "Static", colors: ["FF0000"] }, HEADSET).mode, "Direct");
    assert.equal(R.forDevice({ mode: "Off" }, RAM), null);
    assert.equal(R.forDevice({ mode: "Visor" }, BOARD), null);
    assert.equal(R.forDevice({ mode: "wave" }, HEADSET).mode, "Wave");
});
test("allSettings: \"all\" + an effect → every device that has it or one like it", () => {
    const out = R.allSettings([RAM, BOARD, MOUSE, HEADSET], { other: { mode: "Static" } }, { mode: "Rainbow Wave" });
    assert.deepEqual(Object.keys(out).sort(), ["board", "headset", "mouse", "other", "ram"]);
    assert.equal(out.board.mode, "Spectrum Cycle Wave");
    assert.equal(R.overAll([RAM, MOUSE], {}, { mode: "Rainbow Wave" }).mouse.mode, "Wave");
});

test("applyResult: openrgb refusing a setting is an error even though it exits 0", () => {
    assert.equal(R.applyResult(0, "Wrong number of colors specified for mode Color Pulse\nPlease provide between 2 and 2 colors\n"), "Please provide between 2 and 2 colors");
    assert.equal(R.applyResult(0, "Error: Mode 'Disco' not available for device 'Board'\n"), "Error: Mode 'Disco' not available for device 'Board'");
});

test("applyResult: 0 is fine; otherwise the last line openrgb wrote, or its code", () => {
    assert.equal(R.applyResult(0, "noise"), "");
    assert.equal(R.applyResult(1, "Connecting\nError: device 2 not found\n\n"), "Error: device 2 not found");
    assert.equal(R.applyResult(2, ""), "openrgb: 2");
    assert.ok(R.applyResult(1, "x".repeat(500)).length <= 120);
});
test("a Process that only acts has onExited (Rgb, RgbReact)", () => {
    const fs = require("fs"), path = require("path");
    const root = path.join(__dirname, "..");
    const ok = new Set(["config/Config.qml:notifCloser", "services/SysLook.qml:wrapProc"]);
    const files = require("child_process").execFileSync("git", ["ls-files", "*.qml"], { cwd: root, encoding: "utf8" }).split("\n").filter(x => x);
    const bad = [];
    for (const f of files) {
        for (const m of fs.readFileSync(path.join(root, f), "utf8").matchAll(/Process \{ *id: *(\w+) *;? *\}/g))
            if (!ok.has(f + ":" + m[1])) bad.push(f + ":" + m[1]);
    }
    assert.deepEqual(bad, []);
    const page = fs.readFileSync(path.join(root, "modules/settings/pages/RgbPage.qml"), "utf8");
    assert.match(page, /Rgb\.applyError/, "Settings shows what went wrong");
});
