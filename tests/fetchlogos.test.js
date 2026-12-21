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

// Two runs at once on the same folder (a shell reloading while its run still draws, a second shell):
// both wrote <name>.gif.part.gif and one magick failed (CalledProcessError, seen 2026-12-09 in the
// nested niri; reproduced with two runs side by side). The folder is locked: the second run waits,
// then finds the logos made and draws nothing; each run's partial file is its own.
test("gen-fetch-logos: a run waits for the folder's lock, then sees the logos made", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-logos-"));
    try {
        const version = fs.readFileSync(script, "utf8").match(/^VERSION = "(\w+)"/m)[1];
        const names = ["orbit", "wave", "bars", "cookie", "cachyos", "niri"];
        for (const n of names) fs.writeFileSync(path.join(d, n + ".gif"), "x");
        fs.writeFileSync(path.join(d, ".colors"), [version, ...COLS, ...names.slice().sort()].join(" ") + "\n");
        // another run holds the lock for 1.5 s
        const holder = `import fcntl,sys,time\nf=open(sys.argv[1],"a")\nfcntl.flock(f,fcntl.LOCK_EX)\nprint("held",flush=True)\ntime.sleep(1.5)`;
        const { spawn } = require("node:child_process");
        const h = spawn("python3", ["-I", "-c", holder, path.join(d, ".lock")]);
        return new Promise((resolve, reject) => {
            h.stdout.once("data", () => {
                const t0 = Date.now();
                const r = run(d, ...COLS);
                const waited = Date.now() - t0;
                try {
                    assert.equal(r.status, 0, r.stderr);
                    assert.match(r.stdout, /up to date/);
                    assert.ok(waited > 1000, "did not wait for the lock: " + waited + " ms");
                    resolve();
                } catch (e) { reject(e); }
            });
        }).finally(() => { h.kill(); fs.rmSync(d, { recursive: true, force: true }); });
    } catch (e) { fs.rmSync(d, { recursive: true, force: true }); throw e; }
});

test("gen-fetch-logos: the partial GIF is per process", () => {
    const src = fs.readFileSync(script, "utf8");
    assert.match(src, /part = dst \+ f"\.\{os\.getpid\(\)\}\.part\.gif"/);
});

// P5-5 (audit 6.160.8): ImageMagick drew each SVG frame through Inkscape (its delegate when installed): 288
// Inkscape runs per theme change, each rewriting the user's ~/.local/share/recently-used.xbel — and the
// shell's DesktopEntries, watching ~/.local/share, read every .desktop file again each time (15–24 % CPU for
// over a minute). Frames go to librsvg (rsvg:, else ImageMagick's own msvg:), and magick gets an
// XDG_DATA_HOME of its own: nothing it starts writes the user's data folder.
test("gen-fetch-logos: SVG frames drawn by librsvg / ImageMagick, never a delegate writing the user's data folder", () => {
    for (const [formats, prefix] of [["   RSVG* SVG       rw+   Librsvg SVG renderer\n    MSVG* SVG rw+", "rsvg:"], ["    MSVG* SVG rw+", "msvg:"]]) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-logos-"));
        try {
            const bin = path.join(d, "bin"), out = path.join(d, "out"), data = path.join(d, "data"), log = path.join(d, "log");
            fs.mkdirSync(bin);
            fs.writeFileSync(path.join(bin, "magick"), `#!/bin/sh
if [ "$1" = -list ]; then printf '%s\\n' '${formats}'; exit 0; fi
printf 'XDG_DATA_HOME=%s\\n' "$XDG_DATA_HOME" >> '${log}'
for a; do printf '%s\\n' "$a" >> '${log}'; last=$a; done
: > "$last"
`, { mode: 0o755 });
            const r = spawnSync("python3", ["-I", script, out, ...COLS], { encoding: "utf8",
                env: { ...process.env, PATH: bin + ":" + process.env.PATH, XDG_DATA_HOME: data } });
            assert.equal(r.status, 0, r.stderr);
            const lines = fs.readFileSync(log, "utf8").split("\n");
            const frames = lines.filter(l => /\.svg$/.test(l));
            assert.equal(frames.length, 6 * 48);
            assert.ok(frames.every(f => f.startsWith(prefix)), frames[0]);
            const homes = lines.filter(l => l.startsWith("XDG_DATA_HOME="));
            assert.ok(homes.length > 0 && homes.every(h => h !== "XDG_DATA_HOME=" + data && h !== "XDG_DATA_HOME="), homes[0]);
            assert.ok(!fs.existsSync(data), "nothing written in the user's data folder");
        } finally { fs.rmSync(d, { recursive: true, force: true }); }
    }
});
