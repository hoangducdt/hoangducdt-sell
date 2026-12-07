const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/outputs.js");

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
    // nearest free side: below (push 580) vs right (push 560) → right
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
    const k = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", mode: "2560x1080@60.000", scale: 1, x: 0, y: 0 }], prev);
    assert.match(k, /output "Maker WIDE34 0x0000A1B2" \{\n    mode "2560x1080@60.000"/);
    assert.match(k, /output "Old Maker OLD 1" \{\n    scale 1\.5/);            // not connected now: kept as it was
    assert.equal((k.match(/WIDE34/g) || []).length, 1);
    // the old file by port name: the connected monitor's block is replaced, not doubled
    const k2 = O.toKdl([{ name: "Maker WIDE34 0x0000A1B2", port: "DP-1", mode: "2560x1080@60.000", scale: 1 }], 'output "DP-1" {\n    scale 2\n}\n');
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

// audit 4 R2#3: the wallpaper picker cut one maker's name off every model (a maker written into the
// code); now each monitor's own maker
test("shortModel drops the monitor's own maker in front of its model", () => {
    const O = require("../lib/outputs.js");
    assert.equal(O.shortModel("Maker WIDE34", "Maker Corp"), "WIDE34");
    assert.equal(O.shortModel("maker  View27", "Maker"), "View27");
    assert.equal(O.shortModel("Makerless 24", "Maker Corp"), "Makerless 24");
    assert.equal(O.shortModel("View27", ""), "View27");
    assert.equal(O.shortModel("", "Maker"), "");
    assert.doesNotMatch(require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/wallpaper/WallpaperPicker.qml"), "utf8"), /replace\(\/\^[A-Z]/);
});

// audit 5 R3#17: the scale picker offered only 1–2 — a HiDPI monitor at 2.5 / 3, or niri's own
// fractional scale, could not be chosen nor shown
test("scaleOptions: 1 to 3, plus the current scale when it is none of them (audit 5 R3#17)", () => {
    const { scaleOptions } = require("../lib/outputs.js");
    const vals = o => o.map(x => x.value);
    assert.deepEqual(vals(scaleOptions(1.5)), [1, 1.25, 1.5, 1.75, 2, 2.5, 3]);
    assert.deepEqual(vals(scaleOptions(1.6666666666666667)), [1, 1.25, 1.5, 1.6666666666666667, 1.75, 2, 2.5, 3]);
    assert.equal(scaleOptions(1.6666666666666667).find(x => x.value > 1.6 && x.value < 1.7).label, "1.67");
    assert.deepEqual(vals(scaleOptions(4)).slice(-1), [4]);
    assert.equal(scaleOptions(2).find(x => x.value === 2).label, "2");
});
