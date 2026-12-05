// scripts/gen-fetch-logos.py: the fastfetch logos (animated GIFs in the theme's colours) — the checks
// that run before any drawing (drawing itself takes a minute: checked by hand, see the script).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "gen-fetch-logos.py");
const run = (...args) => spawnSync("python3", ["-I", script, ...args], { encoding: "utf8" });
const COLS = ["#dab9f9", "#d0c1da", "#f3b7be", "#151218"];

test("gen-fetch-logos: refuses anything but #rrggbb colours (they go into SVG attributes)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-logos-"));
    try {
        for (const bad of ["red", "#fff", '#ffffff"/><script', "#gggggg"]) {
            const r = run(d, bad, ...COLS.slice(1));
            assert.notEqual(r.status, 0, bad);
            assert.match(r.stderr, /not a colour/);
        }
        assert.notEqual(run(d).status, 0, "too few arguments");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("gen-fetch-logos: logos already made in these colours by this version are not drawn again", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-logos-"));
    try {
        const version = fs.readFileSync(script, "utf8").match(/^VERSION = "(\w+)"/m)[1];
        // the shell's own shapes + the brand logos in assets/logos
        const names = ["orbit", "wave", "bars", "cookie", "cachyos", "niri"];
        for (const n of ["cachyos", "niri"]) assert.ok(fs.existsSync(path.join(__dirname, "..", "assets", "logos", n + ".svg")), n);
        for (const n of names) fs.writeFileSync(path.join(d, n + ".gif"), "x");
        fs.writeFileSync(path.join(d, ".colors"), [version, ...COLS, ...names.slice().sort()].join(" ") + "\n");
        const r = run(d, ...COLS.map(c => c.toUpperCase()));
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /up to date/);
        assert.equal(fs.readFileSync(path.join(d, "orbit.gif"), "utf8"), "x");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
