// scripts/lib.sh: helpers sourced by the user-level scripts (gen-colors, scheme-previews,
// wall-colors) — 5.69.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const lib = path.join(__dirname, "..", "scripts", "lib.sh");
// a constant script; its paths as arguments, relative to cwd (never spliced into the -c text, never an
// absolute path from the environment in the command — CodeQL js/shell-command-injection-from-environment)
const sh = (script, cwd, args, env) => spawnSync("bash", ["-c", '. "$LIB"; ' + script, "bash"].concat(args || []),
    { cwd, env: Object.assign({}, process.env, { LIB: lib }, env || {}), encoding: "utf8" });
const have = c => spawnSync("sh", ["-c", "command -v " + c]).status === 0;

test("sell_atomic_put: whole file in place, readable (0644 — mktemp's 0600 used to stick), no temp left", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-lib-")), dst = path.join(d, "sub", "colors.json");
    fs.writeFileSync(path.join(d, "in"), '{"a":1}\n');
    const r = sh('sell_atomic_put "$1" "$2"; echo rc=$?', d, ["in", "sub/colors.json"]);
    assert.match(r.stdout, /rc=0/, r.stderr);
    assert.equal(fs.readFileSync(dst, "utf8"), '{"a":1}\n');
    assert.equal(fs.statSync(dst).mode & 0o777, 0o644);
    assert.deepEqual(fs.readdirSync(path.join(d, "sub")), ["colors.json"]);
    fs.rmSync(d, { recursive: true });
});

test("sell_frame_of: a frame of a video, through ffmpeg when ffmpegthumbnailer is missing", { skip: !have("ffmpeg") && "no ffmpeg" }, () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-lib-")), v = path.join(d, "v.mp4"), out = path.join(d, "f.jpg");
    const mk = spawnSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=2", "-pix_fmt", "yuv420p", v]);
    assert.equal(mk.status, 0, String(mk.stderr));
    // a PATH with ffmpeg but without ffmpegthumbnailer
    const bin = path.join(d, "bin");
    fs.mkdirSync(bin);
    for (const c of ["ffmpeg", "bash", "sh", "dirname", "mktemp", "rm", "cat"]) {
        const w = spawnSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).stdout.trim();
        if (w) fs.symlinkSync(w, path.join(bin, c));
    }
    const r = spawnSync("bin/bash", ["-c", '. "$LIB"; sell_frame_of "$1" "$2" 64; echo rc=$?', "bash", "v.mp4", "f.jpg"],
        { cwd: d, env: { PATH: bin, LIB: lib }, encoding: "utf8" });
    assert.match(r.stdout, /rc=0/, r.stderr);
    assert.ok(fs.statSync(out).size > 0);
    fs.rmSync(d, { recursive: true });
});
