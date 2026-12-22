const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/outputs.js");
const Kdl = require("../lib/kdl.js");

test("logicalSize divides the mode by scale", () => {
    assert.deepEqual(O.logicalSize("2560x1080@60.000", 1), { w: 2560, h: 1080 });
    assert.deepEqual(O.logicalSize("3840x2160@60.000", 2), { w: 1920, h: 1080 });
    assert.deepEqual(O.logicalSize("bad", 1), { w: 1920, h: 1080 });
});

test("snapLayout: dropped next to another screen snaps flush and aligns, no overlap", () => {
    const rs = [{ x: 0, y: 0, w: 2560, h: 1080 }, { x: 2600, y: 30, w: 1920, h: 1080 }];
    const out = O.snapLayout(rs, 1);
    assert.deepEqual(out[1], { x: 2560, y: 0, w: 1920, h: 1080 });
    assert.deepEqual(out[0], rs[0]);
});

test("snapLayout: overlapping drop is pushed out to the nearest side", () => {
    const rs = [{ x: 0, y: 0, w: 2560, h: 1080 }, { x: 2000, y: 500, w: 1920, h: 1080 }];
    const out = O.snapLayout(rs, 1);
    assert.equal(out[1].x, 2560);
});

test("snapLayout: placed above, then normalised so the top-left is 0,0", () => {
    const rs = [{ x: 0, y: 0, w: 2560, h: 1080 }, { x: 300, y: -1100, w: 1920, h: 1080 }];
    const out = O.snapLayout(rs, 1);
    assert.deepEqual(out[1], { x: 300, y: 0, w: 1920, h: 1080 });
    assert.deepEqual(out[0], { x: 0, y: 1080, w: 2560, h: 1080 });
});

test("review: snapLayout never leaves overlaps (seeded fuzz)", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const sizes = [[1920, 1080], [2560, 1440], [1080, 1920], [2560, 1080]];
    const ov = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    let bad = 0;
    for (let n = 0; n < 3000; n++) {
        const rs = [];
        for (let i = 0; i < 3; i++) {
            const [w, h] = sizes[Math.floor(rnd() * 4)];
            let r, tries = 0;
            do { r = { x: Math.round(rnd() * 6000), y: Math.round(rnd() * 3000), w, h }; } while (i < 2 && rs.some(q => ov(q, r)) && ++tries < 50);
            rs.push(r);
        }
        if (ov(rs[0], rs[1])) continue;
        const out = O.snapLayout(rs, 2);
        for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (ov(out[i], out[j])) bad++;
    }
    assert.equal(bad, 0);
});

test("toKdl: monitors by make / model / serial (a dock renames ports); unplugged ones kept from the old file (audit R3#9)", () => {
    const O = require("../lib/outputs.js");
    assert.equal(O.outputId({ name: "DP-5", make: "Dell Inc.", model: "DELL U2720Q", serial: "ABC123" }), "Dell Inc. DELL U2720Q ABC123");
    assert.equal(O.outputId({ name: "eDP-1", make: "", model: "", serial: "" }), "eDP-1");
    const prev = 'output "Maker WIDE34 0x0000A1B2" {\n    mode "2560x1080@99.943"\n    scale 1\n}\n\noutput "Old Maker OLD 1" {\n    scale 1.5\n    position x=0 y=0\n}\n';
    const k = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", mode: "2560x1080@60.000", scale: 1, x: 0, y: 0 }], prev, Kdl.parse);
    assert.match(k, /output "Maker WIDE34 0x0000A1B2" \{\n {4}mode "2560x1080@60.000"/);
    assert.match(k, /output "Old Maker OLD 1" \{\n {4}scale 1\.5/);
    assert.equal((k.match(/WIDE34/g) || []).length, 1);
    const k2 = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", port: "DP-1", mode: "2560x1080@60.000", scale: 1 }], 'output "DP-1" {\n    scale 2\n}\n', Kdl.parse);
    assert.doesNotMatch(k2, /output "DP-1"/);
});

test("two identical monitors (same make / model / generic serial) → each block under its port, never two blocks with one name (audit 3 R3#8)", () => {
    const O = require("../lib/outputs.js");
    const a = { name: "DP-1", make: "Maker", model: "OFFICE24", serial: "0x01010101" }, b = { name: "DP-2", make: "Maker", model: "OFFICE24", serial: "0x01010101" };
    assert.equal(O.outputId(a, [a, b]), "DP-1");
    assert.equal(O.outputId(a, [a]), "Maker OFFICE24 0x01010101");
    const k = O.toKdl([{ name: "Maker OFFICE24 0x01010101", port: "DP-1", scale: 1, x: 0, y: 0 }, { name: "Maker OFFICE24 0x01010101", port: "DP-2", scale: 1, x: 1920, y: 0 }], "");
    assert.match(k, /output "DP-1" \{[\s\S]*position x=0/);
    assert.match(k, /output "DP-2" \{[\s\S]*position x=1920/);
    assert.doesNotMatch(k, /OFFICE24/);
});

test("shortModel drops the monitor's own maker in front of its model", () => {
    const O = require("../lib/outputs.js");
    assert.equal(O.shortModel("Maker WIDE34", "Maker Corp"), "WIDE34");
    assert.equal(O.shortModel("maker  View27", "Maker"), "View27");
    assert.equal(O.shortModel("Makerless 24", "Maker Corp"), "Makerless 24");
    assert.equal(O.shortModel("View27", ""), "View27");
    assert.equal(O.shortModel("", "Maker"), "");
    assert.doesNotMatch(require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/wallpaper/WallpaperPicker.qml"), "utf8"), /replace\(\/\^[A-Z]/);
});

test("scaleOptions: 1 to 3, plus the current scale when it is none of them (audit 5 R3#17)", () => {
    const { scaleOptions } = require("../lib/outputs.js");
    const vals = o => o.map(x => x.value);
    assert.deepEqual(vals(scaleOptions(1.5)), [1, 1.25, 1.5, 1.75, 2, 2.5, 3]);
    assert.deepEqual(vals(scaleOptions(1.6666666666666667)), [1, 1.25, 1.5, 1.6666666666666667, 1.75, 2, 2.5, 3]);
    assert.equal(scaleOptions(1.6666666666666667).find(x => x.value > 1.6 && x.value < 1.7).label, "1.67");
    assert.deepEqual(vals(scaleOptions(4)).slice(-1), [4]);
    assert.equal(scaleOptions(2).find(x => x.value === 2).label, "2");
});

test("toKdl: lines the user added to a connected monitor's block survive Apply (6.165.1)", () => {
    const prev = 'output "DP-1" {\n    mode "1920x1080@60.000"\n    scale 1\n    position x=0 y=0\n    transform "90"\n    focus-at-startup\n    variable-refresh-rate on-demand=true\n    layout {\n        gaps 4\n        struts { left 8; }\n    }\n    // off\n}\n';
    const k = O.toKdl([{ name: "DP-1", port: "DP-1", mode: "2560x1440@144.000", scale: 2, x: 10, y: 0 }], prev, Kdl.parse);
    assert.match(k, /mode "2560x1440@144\.000"\n {4}scale 2\n {4}position x=10 y=0/);
    assert.match(k, /transform "90"/);
    assert.match(k, /focus-at-startup/);
    assert.match(k, /layout \{\n {8}gaps 4\n {8}struts \{ left 8; \}\n {4}\}/);
    assert.equal((k.match(/^ {4}(mode|scale|position) /gm) || []).length, 3);
    assert.doesNotMatch(k, /variable-refresh-rate|\boff\b/);
    assert.equal(O.toKdl([{ name: "DP-1", port: "DP-1", mode: "2560x1440@144.000", scale: 2, x: 10, y: 0 }], k, Kdl.parse), k);
});

test("toKdl: a one-line block and a block under the port name keep their extra lines too (6.165.1)", () => {
    const k = O.toKdl([{ name: "Maker A 1", port: "DP-1", scale: 1 }, { name: "DP-2", port: "DP-2", scale: 1 }], 'output "DP-1" { scale 2; backdrop-color "#111"; }\noutput "DP-9" { scale 3; }\n', Kdl.parse);
    assert.match(k, /output "Maker A 1" \{\n {4}scale 1\n {4}position x=0 y=0\n {4}backdrop-color "#111"\n\}/);
    assert.match(k, /output "DP-9" \{ scale 3; \}/);
    assert.doesNotMatch(k, /output "DP-1"/);
});

test("transform: niri's JSON names, angle + mirror and back; a quarter turn swaps the logical size (6.165.2)", () => {
    assert.equal(O.transformName("Normal"), "normal");
    assert.equal(O.transformName("90"), "90");
    assert.equal(O.transformName("Flipped"), "flipped");
    assert.equal(O.transformName("Flipped270"), "flipped-270");
    assert.equal(O.transformName("sideways"), "normal");
    for (const t of O.TRANSFORMS) { const p = O.transformParts(t); assert.equal(O.transformOf(p.angle, p.flipped), t); }
    assert.deepEqual(O.logicalSize("2560x1440@60.000", 1, "90"), { w: 1440, h: 2560 });
    assert.deepEqual(O.logicalSize("2560x1440@60.000", 1, "flipped-180"), { w: 2560, h: 1440 });
});

test("toKdl: transform is written only when chosen, otherwise the file's own stays; normal removes it (6.165.2)", () => {
    const prev = 'output "DP-1" {\n    transform "90"\n}\n', base = { name: "DP-1", scale: 1 };
    assert.match(O.toKdl([base], prev, Kdl.parse), /transform "90"/);
    const k = O.toKdl([Object.assign({ transform: "flipped-90" }, base)], prev, Kdl.parse);
    assert.equal((k.match(/transform/g) || []).length, 1);
    assert.match(k, /transform "flipped-90"/);
    assert.doesNotMatch(O.toKdl([Object.assign({ transform: "normal" }, base)], prev, Kdl.parse), /transform/);
});

test("VRR has three modes, on demand is read back from the file (6.165.2)", () => {
    const o = { name: "DP-1", scale: 1 };
    const k = O.toKdl([Object.assign({ vrr: "demand" }, o)], "", Kdl.parse);
    assert.match(k, /variable-refresh-rate on-demand=true/);
    assert.equal(O.vrrMode(o, k, Kdl.parse, false), "demand");
    assert.match(O.toKdl([Object.assign({ vrr: "on" }, o)], k, Kdl.parse), /variable-refresh-rate\n/);
    assert.doesNotMatch(O.toKdl([Object.assign({ vrr: "off" }, o)], k, Kdl.parse), /variable-refresh-rate/);
    assert.equal(O.vrrMode(o, "", Kdl.parse, true), "on");
    assert.equal(O.vrrMode(o, "", Kdl.parse, false), "off");
});

test("commands: one niri call per setting, transform and VRR only when known; risky covers what can blank a screen (6.165.2)", () => {
    const live = { name: "DP-1", mode: "1920x1080@60.000", scale: 1, x: 0, y: 0, transform: "normal" };
    assert.deepEqual(O.commands(Object.assign({}, live, { transform: "90", vrr: "demand" })).map(c => c.slice(4)),
        [["mode", "1920x1080@60.000"], ["scale", "1"], ["transform", "90"], ["position", "set", "0", "0"], ["vrr", "on", "--on-demand"]]);
    assert.equal(O.commands(Object.assign({}, live, { transform: undefined })).length, 3);
    assert.equal(O.risky(live, Object.assign({}, live, { x: 50, vrr: "on" })), false);
    for (const d of [{ mode: "800x600@60.000" }, { scale: 2 }, { transform: "180" }]) assert.equal(O.risky(live, Object.assign({}, live, d)), true);
});

test("resizeLayout: neighbours to the right and below follow a resized screen, no gap and no overlap (6.165.2)", () => {
    const rs = [{ x: 0, y: 0, w: 2560, h: 1440 }, { x: 2560, y: 0, w: 1920, h: 1080 }, { x: 0, y: 1440, w: 1920, h: 1080 }];
    const out = O.resizeLayout(rs, 0, 1440, 2560);
    assert.deepEqual(out.map(r => [r.x, r.y]), [[0, 0], [1440, 0], [0, 2560]]);
    assert.deepEqual(O.resizeLayout(out, 0, 2560, 1440), rs);
});

test("focus-at-startup: written for the chosen monitor, taken off the others, left alone when not touched (6.167.2)", () => {
    const prev = 'output "DP-1" {\n    scale 1\n    focus-at-startup\n}\n', a = { name: "DP-1", scale: 1 }, b = { name: "DP-2", scale: 1 };
    assert.equal(O.startFocus(a, prev, Kdl.parse), true);
    assert.equal(O.startFocus(b, prev, Kdl.parse), false);
    const k = O.toKdl([Object.assign({ focus: false }, a), Object.assign({ focus: true }, b)], prev, Kdl.parse);
    assert.deepEqual([O.startFocus(a, k, Kdl.parse), O.startFocus(b, k, Kdl.parse)], [false, true]);
    assert.equal((O.toKdl([a, b], prev, Kdl.parse).match(/focus-at-startup/g) || []).length, 1);
    assert.equal((O.toKdl([Object.assign({ focus: true }, a)], prev, Kdl.parse).match(/focus-at-startup/g) || []).length, 1);
});
