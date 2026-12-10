const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const script = path.join(root, "scripts/scheme-previews.sh");

// a fake matugen: the colours depend on the scheme (-t) so each entry can be told apart
function fakeBin(dir) {
    const bin = path.join(dir, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "matugen"), `#!/usr/bin/env python3
import json, sys
a = sys.argv
if "--show-source-colors" in a:
    print("#aa0000\\n#00bb00\\n#0000cc")
    sys.exit(0)
t = a[a.index("-t") + 1] + a[a.index("--source-color-index") + 1]
h = "#%06x" % (abs(hash(t)) % 0xffffff)
c = lambda: {"dark": {"color": h}, "light": {"color": "#ffffff"}, "default": {"color": h}}
keys = ["primary", "secondary", "tertiary", "surface", "surface_container", "surface_container_highest", "primary_container", "on_surface", "on_primary"]
print(json.dumps({"colors": {k: c() for k in keys}}))
`, { mode: 0o755 });
    return bin;
}

test("scheme-previews.sh: one swatch set per matugen scheme, dark and light; cached", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sp-"));
    try {
        const bin = fakeBin(tmp);
        const img = path.join(tmp, "w.png");
        fs.writeFileSync(img, "x");
        const out = path.join(tmp, "c", "p.json");
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
        let r = spawnSync("bash", [script, img, out], { encoding: "utf8", env });
        assert.equal(r.status, 0, r.stderr);
        const d = JSON.parse(fs.readFileSync(out, "utf8"));
        assert.equal(d.source, img);
        const names = ["scheme-tonal-spot", "scheme-vibrant", "scheme-expressive", "scheme-content", "scheme-fidelity", "scheme-fruit-salad", "scheme-rainbow", "scheme-neutral", "scheme-monochrome"];
        assert.deepEqual(Object.keys(d.schemes).sort(), names.slice().sort());
        for (const n of names) {
            for (const m of ["dark", "light"]) {
                const s = d.schemes[n][m];
                for (const k of ["primary", "secondary", "tertiary", "surface", "surfaceContainer", "primaryContainer", "onSurface"]) assert.match(s[k], /^#[0-9a-f]{6}$/, `${n} ${m} ${k}`);
            }
        }
        assert.notEqual(d.schemes["scheme-vibrant"].dark.primary, d.schemes["scheme-neutral"].dark.primary);
        // cached: the same source isn't recomputed
        const ino = fs.statSync(out).ino;
        r = spawnSync("bash", [script, img, out], { encoding: "utf8", env });
        assert.equal(r.status, 0);
        assert.equal(fs.statSync(out).ino, ino);
        // missing image → error, nothing written
        const o2 = path.join(tmp, "c", "q.json");
        assert.notEqual(spawnSync("bash", [script, path.join(tmp, "nope.png"), o2], { env }).status, 0);
        assert.ok(!fs.existsSync(o2));
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("scheme-previews.sh: the wallpaper's source colours; previews for the chosen one (cached per index)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sp-"));
    try {
        const bin = fakeBin(tmp);
        const img = path.join(tmp, "w.png");
        fs.writeFileSync(img, "x");
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
        const o0 = path.join(tmp, "p0.json"), o2 = path.join(tmp, "p2.json");
        assert.equal(spawnSync("bash", [script, img, o0], { env }).status, 0);
        assert.equal(spawnSync("bash", [script, img, o2, "2"], { env }).status, 0);
        const d0 = JSON.parse(fs.readFileSync(o0, "utf8")), d2 = JSON.parse(fs.readFileSync(o2, "utf8"));
        assert.deepEqual(d0.sources, ["#aa0000", "#00bb00", "#0000cc"]);
        assert.equal(d0.index, 0);
        assert.equal(d2.index, 2);
        assert.notEqual(d0.schemes["scheme-tonal-spot"].dark.primary, d2.schemes["scheme-tonal-spot"].dark.primary);
        // a cache file made for another index is not reused
        assert.equal(spawnSync("bash", [script, img, o0, "1"], { env }).status, 0);
        assert.equal(JSON.parse(fs.readFileSync(o0, "utf8")).index, 1);
        // a bad index is 0, never passed through
        assert.equal(spawnSync("bash", [script, img, o2, "9; x"], { env }).status, 0);
        assert.equal(JSON.parse(fs.readFileSync(o2, "utf8")).index, 0);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});
