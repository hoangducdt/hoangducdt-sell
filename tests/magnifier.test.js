const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/magnifier.js");

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("levels: steps go up and down through the same list and stop at 1 and 12", () => {
    const up = [1];
    while (M.step(up[up.length - 1], 1) !== up[up.length - 1]) up.push(M.step(up[up.length - 1], 1));
    assert.equal(up[up.length - 1], 12);
    const down = [12];
    while (M.step(down[down.length - 1], -1) !== down[down.length - 1]) down.push(M.step(down[down.length - 1], -1));
    assert.deepEqual(down.reverse(), up);
    for (let n = 1; n <= 9; n++) assert.ok(up.includes(n), "key " + n);
    assert.equal(M.step(2.1, 1), 2.5);
    assert.equal(M.step(2.1, -1), 2);
});

test("clampZoom: junk gives the default, numbers stay in 1-12", () => {
    assert.equal(M.clampZoom("x"), 2);
    assert.equal(M.clampZoom(undefined), 2);
    assert.equal(M.clampZoom(0.2), 1);
    assert.equal(M.clampZoom(99), 12);
    assert.equal(M.clampZoom("3"), 3);
});

test("zooming: the picture point under the pointer stays put, to half a physical pixel", () => {
    for (const scale of [1, 1.25, 1.5, 2])
        for (const p of [0, 13.4, 511.8, 1023.2, 1024])
            for (const z of [1, 1.25, 2, 3.5, 7, 12]) {
                const off = M.offset(p, 1024, z, scale);
                near(p, off + p * z, 0.5 / scale + 1e-9, `scale ${scale} z ${z} p ${p}`);
            }
});

test("panning: the view never leaves the picture and reaches both edges", () => {
    for (const z of [1, 2, 5, 12]) {
        for (const p of [-50, 0, 300, 1000, 1400]) {
            const off = M.offset(p, 1000, z, 1);
            assert.ok(off <= 0 && off + 1000 * z >= 1000, `z ${z} p ${p}: ${off}`);
        }
        assert.equal(M.offset(0, 1000, z, 1) + 0, 0);
        assert.equal(M.offset(1000, 1000, z, 1) + 1000 * z, 1000);
    }
});

test("offsets land on whole physical pixels", () => {
    for (const scale of [1.25, 1.5, 1.75])
        for (const p of [3.3, 77.7, 640.1]) {
            const px = M.offset(p, 1024, 3, scale) * scale;
            near(px, Math.round(px), 1e-6, `scale ${scale} p ${p}`);
        }
});

test("scale mapping: physical picture size over logical window size, fractional included", () => {
    assert.equal(M.scaleOf(2560, 2048), 1.25);
    assert.equal(M.scaleOf(1920, 1280), 1.5);
    assert.equal(M.scaleOf(0, 1280), 1);
    assert.equal(M.scaleOf(1920, 0), 1);
    const s = M.scaleOf(2560, 2048), z = 4, off = M.offset(700, 2048, z, s);
    near(M.pixelAt(700, off, z, s), 700 * 1.25, 0.5, "source pixel under the pointer");
});

test("lens: the point under the pointer is in the middle of the lens", () => {
    for (const scale of [1, 1.25, 1.5]) for (const z of [1, 2, 6]) for (const p of [0, 333.3, 1024]) {
        const l = M.lens(p, 320, z, scale);
        near(l.pos + 160, p, 0.5 / scale + 1e-9, "lens position");
        near(l.pos + l.offset + p * z, p, 0.5 / scale + 1e-9, "lens content");
    }
});

test("sharp pixels from 4x", () => {
    assert.deepEqual([1, 2, 3.5, 4, 12].map(M.sharp), [false, false, false, true, true]);
});

test("colours: levels for inverted and high contrast", () => {
    assert.equal(M.levels(false, false), null);
    const inv = M.levels(true, false), con = M.levels(false, true), both = M.levels(true, true);
    assert.deepEqual([inv.minOut, inv.maxOut], ["#00ffffff", "#ff000000"]);
    assert.deepEqual([con.minOut, con.maxOut], ["#00000000", "#ffffffff"]);
    assert.notEqual(con.minIn, inv.minIn);
    assert.deepEqual([both.minIn, both.maxIn, both.minOut], [con.minIn, con.maxIn, inv.minOut]);
});

test("start: settings are checked; remembering writes only what changed", () => {
    assert.deepEqual(M.start({}), { zoom: 2, mode: "full", invert: false, contrast: false });
    assert.deepEqual(M.start({ zoom: 40, mode: "junk", invert: true, contrast: 1 }), { zoom: 12, mode: "full", invert: true, contrast: false });
    assert.equal(M.start({ mode: "lens" }).mode, "lens");
    const cfg = { zoom: 2, mode: "full", invert: false, contrast: false };
    assert.deepEqual(M.changes(cfg, { zoom: 2, mode: "full", invert: false, contrast: false }), []);
    assert.deepEqual(M.changes(cfg, { zoom: 5, mode: "lens", invert: false, contrast: false }), [["zoom", 5], ["mode", "lens"]]);
});

test("capture: one output, uncompressed, bounded in time, older pictures removed only once the new one is there", () => {
    const { execFileSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mag-")), bin = path.join(dir, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "grim"), "#!/bin/sh\nprintf '%s\\n' \"$@\" > \"$LOG\"\nfor f; do :; done\n: > \"$f\"\n", { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "sell-magnifier-1.ppm"), "old");
    const file = M.shotFile(dir, 2), argv = M.shotArgv(dir, file, "DP 1; x");
    execFileSync(argv[0], argv.slice(1), { env: Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH, LOG: path.join(dir, "log") }) });
    assert.deepEqual(fs.readFileSync(path.join(dir, "log"), "utf8").trim().split("\n"), ["-t", "ppm", "-o", "DP 1; x", file]);
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".ppm")), ["sell-magnifier-2.ppm"]);
    fs.writeFileSync(path.join(bin, "grim"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    assert.throws(() => execFileSync(argv[0], M.shotArgv(dir, M.shotFile(dir, 3), "x").slice(1), { env: Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH }) }));
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".ppm")), ["sell-magnifier-2.ppm"]);
    fs.rmSync(dir, { recursive: true });
});
