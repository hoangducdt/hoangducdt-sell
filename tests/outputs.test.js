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
    const k = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", mode: "2560x1080@60.000", scale: 1, x: 0, y: 0 }], prev, Kdl);
    assert.match(k, /output "Maker WIDE34 0x0000A1B2" \{\n {4}mode "2560x1080@60.000"/);
    assert.match(k, /output "Old Maker OLD 1" \{\n {4}scale 1\.5/);
    assert.equal((k.match(/WIDE34/g) || []).length, 1);
    const k2 = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", port: "DP-1", mode: "2560x1080@60.000", scale: 1 }], 'output "DP-1" {\n    scale 2\n}\n', Kdl);
    assert.doesNotMatch(k2, /output "DP-1"/);
});

test("two identical monitors (same make / model / generic serial) → each block under its port, never two blocks with one name (audit 3 R3#8)", () => {
    const O = require("../lib/outputs.js");
    const a = { name: "DP-1", make: "Maker", model: "OFFICE24", serial: "0x01010101" }, b = { name: "DP-2", make: "Maker", model: "OFFICE24", serial: "0x01010101" };
    assert.equal(O.outputId(a, [a, b]), "DP-1");
    assert.equal(O.outputId(a, [a]), "Maker OFFICE24 0x01010101");
    const k = O.toKdl([{ name: "Maker OFFICE24 0x01010101", port: "DP-1", scale: 1, x: 0, y: 0 }, { name: "Maker OFFICE24 0x01010101", port: "DP-2", scale: 1, x: 1920, y: 0 }], "", Kdl);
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
    const k = O.toKdl([{ name: "DP-1", port: "DP-1", mode: "2560x1440@144.000", scale: 2, x: 10, y: 0 }], prev, Kdl);
    assert.match(k, /mode "2560x1440@144\.000"\n {4}scale 2\n {4}position x=10 y=0/);
    assert.match(k, /transform "90"/);
    assert.match(k, /focus-at-startup/);
    assert.match(k, /layout \{\n {8}gaps 4\n {8}struts \{ left 8; \}\n {4}\}/);
    assert.equal((k.match(/^ {4}(mode|scale|position) /gm) || []).length, 3);
    assert.match(k, /variable-refresh-rate on-demand=true/);
    assert.equal(Kdl.parse(k)[0].children.some(c => c.name === "off"), false);
    assert.equal(O.toKdl([{ name: "DP-1", port: "DP-1", mode: "2560x1440@144.000", scale: 2, x: 10, y: 0 }], k, Kdl), k);
});

test("toKdl: a one-line block and a block under the port name keep their extra lines too (6.165.1)", () => {
    const k = O.toKdl([{ name: "Maker A 1", port: "DP-1", scale: 1 }, { name: "DP-2", port: "DP-2", scale: 1 }], 'output "DP-1" { scale 2; backdrop-color "#111"; }\noutput "DP-9" { scale 3; }\n', Kdl);
    assert.match(k, /output "Maker A 1" \{[^}]*scale 1;[^}]*backdrop-color "#111"/);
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
    assert.match(O.toKdl([base], prev, Kdl), /transform "90"/);
    const k = O.toKdl([Object.assign({ transform: "flipped-90" }, base)], prev, Kdl);
    assert.equal((k.match(/transform/g) || []).length, 1);
    assert.match(k, /transform "flipped-90"/);
    assert.doesNotMatch(O.toKdl([Object.assign({ transform: "normal" }, base)], prev, Kdl), /transform/);
});

test("VRR has three modes, on demand is read back from the file (6.165.2)", () => {
    const o = { name: "DP-1", scale: 1 };
    const k = O.toKdl([Object.assign({ vrr: "demand" }, o)], "", Kdl);
    assert.match(k, /variable-refresh-rate on-demand=true/);
    assert.equal(O.vrrMode(o, k, Kdl.parse, false), "demand");
    assert.match(O.toKdl([Object.assign({ vrr: "on" }, o)], k, Kdl), /variable-refresh-rate\n/);
    assert.doesNotMatch(O.toKdl([Object.assign({ vrr: "off" }, o)], k, Kdl), /variable-refresh-rate/);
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
    const k = O.toKdl([Object.assign({ focus: false }, a), Object.assign({ focus: true }, b)], prev, Kdl);
    assert.deepEqual([O.startFocus(a, k, Kdl.parse), O.startFocus(b, k, Kdl.parse)], [false, true]);
    assert.equal((O.toKdl([a, b], prev, Kdl).match(/focus-at-startup/g) || []).length, 1);
    assert.equal((O.toKdl([Object.assign({ focus: true }, a)], prev, Kdl).match(/focus-at-startup/g) || []).length, 1);
});

test("toKdl edits in place: comments, other nodes and other monitors' blocks stay byte for byte (audit 12 R1#2, R3#1)", () => {
    const prev = '// mine\nlayout { gaps 9; }\n\noutput "HDMI-A-9" { scale 3; }\noutput "DP-1" {\n    // my note\n    scale 1 // why\n    background-color "#003300"\n}\n/* tail */\n';
    const k = O.toKdl([{ name: "DP-1", port: "DP-1", mode: "1920x1080@60.000", scale: 1.5, x: 0, y: 0 }], prev, Kdl);
    for (const keep of ["// mine\n", "layout { gaps 9; }\n", 'output "HDMI-A-9" { scale 3; }\n', "    // my note\n", '    background-color "#003300"\n', "/* tail */"]) assert.ok(k.includes(keep), keep + "\n" + k);
    assert.match(k, /scale 1\.5 \/\/ why/);
});

test("a second identical screen: the block saved under the shared name no longer comes before the port blocks (audit 12 R3#3)", () => {
    const prev = 'output "Maker M 1" {\n    scale 1.5\n    background-color "#111111"\n}\n';
    const out = p => ({ name: p, port: p, ident: "Maker M 1", scale: 1.25 });
    const k = O.toKdl([out("DP-1"), out("DP-2")], prev, Kdl);
    assert.doesNotMatch(k, /output "Maker M 1"/);
    assert.equal((k.match(/background-color "#111111"/g) || []).length, 2);
    assert.deepEqual(Kdl.parse(k).map(n => n.args[0]), ['"DP-1"', '"DP-2"']);
});

test("a custom mode stays custom; an unsupported VRR leaves the user's line (audit 12 R3#6)", () => {
    const prev = 'output "DP-1" {\n    mode custom=true "1920x1080@50"\n    variable-refresh-rate on-demand=true\n    modeline 1 2 3 4 5 6 7 8 9 "+hsync" "+vsync"\n}\n';
    const k = O.toKdl([{ name: "DP-1", mode: "1920x1080@50.000", custom: true, scale: 2 }], prev, Kdl);
    assert.match(k, /mode custom=true "1920x1080@50\.000"/);
    assert.match(k, /variable-refresh-rate on-demand=true/);
    assert.match(k, /modeline/);
    const l = O.toKdl([{ name: "DP-1", mode: "2560x1440@60.000", scale: 2 }], prev, Kdl);
    assert.match(l, /mode "2560x1440@60\.000"/);
    assert.doesNotMatch(l, /custom=true|modeline/);
    assert.deepEqual(O.commands({ name: "DP-1", mode: "1920x1080@50.000", custom: true, scale: 1, x: 0, y: 0 })[0], ["niri", "msg", "output", "DP-1", "custom-mode", "1920x1080@50.000"]);
});

test("an output block in another file: its own lines come along, and it is reported (audit 12 R3#2)", () => {
    const user = 'output "DP-1" {\n    scale 1\n    background-color "#222222"\n    layout { gaps 4; }\n}\noutput "DP-7" { scale 1; }\n';
    const k = O.toKdl([{ name: "Maker M 1", port: "DP-1", scale: 1.5 }], "// sell: no overrides yet\n", Kdl, user);
    assert.match(k, /output "Maker M 1" \{/);
    assert.match(k, /scale 1\.5/);
    assert.match(k, /background-color "#222222"/);
    assert.match(k, /layout \{ gaps 4; \}/);
    assert.doesNotMatch(k, /DP-7|no overrides/);
    assert.deepEqual(O.foreign([{ name: "Maker M 1", port: "DP-1" }, { name: "DP-3", port: "DP-3" }], user, Kdl.parse), ["DP-1"]);
});

test("Apply keeps focus-at-startup and on-demand VRR written in the user's own file when only the scale changed (audit 13 S3#1)", () => {
    const raw = { name: "DP-1", make: "Maker", model: "M", serial: "1" }, user = 'output "Maker M 1" {\n    variable-refresh-rate on-demand=true\n    focus-at-startup\n}\n';
    const t = O.target(raw, [raw]);
    const live = text => ({ vrr: O.vrrMode(t, text, Kdl.parse, false, user), focus: O.startFocus(t, text, Kdl.parse, user) });
    assert.deepEqual(live(""), { vrr: "demand", focus: true });
    const k = O.toKdl([{ ...t, scale: 1.25, ...live("") }], "", Kdl, user);
    assert.match(k, /variable-refresh-rate on-demand=true/);
    assert.match(k, /focus-at-startup/);
    const off = O.toKdl([{ ...t, scale: 1.25, vrr: "off", focus: false }], k, Kdl, user);
    assert.deepEqual(live(off), { vrr: "off", focus: false });
});

test("a block named the way niri prints it (no serial → Unknown, any letter case) belongs to that screen (audit 13 S3#2)", () => {
    const raw = { name: "eDP-1", make: "BOE", model: "NE160", serial: null }, t = O.target(raw, [raw]);
    for (const id of ["BOE NE160 Unknown", "boe ne160 unknown", "edp-1"]) {
        const user = `output "${id}" {\n    background-color "#111"\n}\n`;
        assert.deepEqual(O.foreign([t], user, Kdl.parse), ["eDP-1"], id);
        const k = O.toKdl([{ ...t, scale: 1.5 }], "", Kdl, user);
        assert.match(k, /output "eDP-1" \{\n\s+background-color "#111"/, id);
        const again = O.toKdl([{ ...t, scale: 2 }], k.replace('"eDP-1"', `"${id}"`), Kdl, "");
        assert.equal(again.match(/^output /gm).length, 1, id + "\n" + again);
        assert.match(again, /output "eDP-1" \{\n\s+background-color "#111"\n\s+scale 2/, id);
    }
    assert.deepEqual(O.foreign([O.target({ name: "DP-9" }, [])], 'output "Unknown Unknown Unknown" { off; }', Kdl.parse), []);
});
