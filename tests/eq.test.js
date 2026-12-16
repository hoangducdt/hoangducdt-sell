const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../lib/eq.js");

test("ten bands and presets of ten gains within range", () => {
    assert.equal(Q.BANDS.length, 10);
    for (const name of Q.PRESET_ORDER) {
        assert.equal(Q.PRESETS[name].length, 10, name);
        for (const g of Q.PRESETS[name]) assert.ok(g >= Q.MIN && g <= Q.MAX);
    }
    assert.deepEqual(Q.PRESETS.Flat, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("clampGains sanitises bad input", () => {
    assert.deepEqual(Q.clampGains([100, -100, "x", 3.33333]), [12, -12, 0, 3.3, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(Q.clampGains(null), Q.PRESETS.Flat);
});

test("presetFor finds a matching preset or Custom", () => {
    assert.equal(Q.presetFor(Q.PRESETS.Bass), "Bass");
    assert.equal(Q.presetFor([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "Custom");
});

test("paramsArg is a SPA-JSON Props object for pw-cli set-param", () => {
    const s = Q.paramsArg([1, 0, 0, 0, 0, 0, 0, 0, 0, -2.5]);
    assert.ok(s.startsWith("{ params = [ "));
    assert.ok(s.includes('"eq_band_1:Gain" 1'));
    assert.ok(s.includes('"eq_band_10:Gain" -2.5'));
});

test("conf builds a filter-chain sink targeting the real output", () => {
    const c = Q.conf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "alsa_output.pci-0000_00_1f.3.analog-stereo");
    assert.ok(c.includes("libpipewire-module-filter-chain"));
    assert.ok(c.includes('node.name = "sell_eq_input"'));
    assert.ok(c.includes('target.object = "alsa_output.pci-0000_00_1f.3.analog-stereo"'));
    assert.equal((c.match(/label = bq_/g) || []).length, 10);
    assert.ok(c.includes("bq_lowshelf") && c.includes("bq_highshelf"));
});

test("conf refuses a target with quotes or newlines (no config injection)", () => {
    const c = Q.conf(Q.PRESETS.Flat, 'evil" }\n{ name = x');
    assert.ok(!c.includes("target.object"));
});

test("isSafeTarget / hardware sink filter", () => {
    assert.equal(Q.isSafeTarget("alsa_output.pci-0000_0a_00.4.iec958-stereo"), true);
    assert.equal(Q.isSafeTarget('a"b'), false);
    assert.equal(Q.isSafeTarget(""), false);
    assert.equal(Q.isHardwareSink({ name: "alsa_output.x", properties: { "device.id": "42" } }), true);
    assert.equal(Q.isHardwareSink({ name: "easyeffects_sink", properties: { "node.virtual": "true" } }), false);
    assert.equal(Q.isHardwareSink({ name: "sell_eq_input", properties: { "device.id": "1" } }), false);
    assert.equal(Q.isHardwareSink({ name: "loop", properties: { "device.id": "3", "node.link-group": "g" } }), false);
    assert.equal(Q.isHardwareSink({ name: "bluez_output.AA_BB.1", properties: {} }), true);
    assert.equal(Q.isHardwareSink({ name: "effect_input.eq6", properties: {} }), false);
});

test("moveArgs: the running EQ's output moves to another device live (no rebuild, the EQ sink never goes away)", () => {
    assert.deepEqual(Q.moveArgs(118, "alsa_output.usb-x.analog-stereo"), ["pw-metadata", "118", "target.object", "alsa_output.usb-x.analog-stereo"]);
    assert.equal(Q.moveArgs(118, "sell_eq_input"), null);      // never onto itself
    assert.equal(Q.moveArgs(undefined, "alsa_output.x"), null);
});

// a fresh install has no eq.json yet: no warning at every start (seen in the clean-install log)
test("Equalizer: a missing eq.json is not an error", () => {
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Equalizer.qml"), "utf8");
    assert.match(q, /path: Paths\.stateDir \+ "\/eq\.json"[\s\S]{0,80}printErrors: false/);
});

// same for the wallpaper colour cache: none yet on a fresh install (seen in the 2026-12-05 clean-install log)
test("WallColors: a missing wallcolors.json is not an error", () => {
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/WallColors.qml"), "utf8");
    assert.match(q, /path: Paths\.cacheDir \+ "\/wallcolors\.json"[\s\S]{0,80}printErrors: false/);
});

test("conf mono (6.79): L + R mixed at half gain before the bands, the result teed to both outputs", () => {
    const c = Q.conf(Q.PRESETS.Flat, "alsa_output.x", true);
    assert.match(c, /name = mono_mix label = mixer control = \{ "Gain 1" = 0\.5 "Gain 2" = 0\.5 \}/);
    assert.match(c, /output = "mono_mix:Out" input = "eq_band_1:In"/);
    assert.match(c, /output = "eq_band_10:Out" input = "mono_l:In"/);
    assert.match(c, /output = "eq_band_10:Out" input = "mono_r:In"/);
    assert.match(c, /inputs = \[ "mono_mix:In 1" "mono_mix:In 2" \]/);
    assert.match(c, /outputs = \[ "mono_l:Out" "mono_r:Out" \]/);
    assert.match(c, /node\.description = "Mono \(sell\)"/);
    // stereo: no mixer, the graph duplicated per channel as before
    const s = Q.conf(Q.PRESETS.Flat, "alsa_output.x", false);
    assert.doesNotMatch(s, /mono_mix|inputs =|outputs =/);
    assert.equal(Q.conf(Q.PRESETS.Flat, "alsa_output.x"), s);
});
