const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const lib = path.join(__dirname, "..", "scripts", "lib.sh");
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

test("sell_frame_of: a frame of a video through ffmpeg alone (no ffmpegthumbnailer), fitted in the box, a clip shorter than the seek still gives one", { skip: !have("ffmpeg") && "no ffmpeg" }, () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-lib-"));
    try {
        const bin = path.join(d, "bin");
        fs.mkdirSync(bin);
        for (const c of ["ffmpeg", "bash", "sh", "dirname", "mktemp", "rm", "cat"]) {
            const w = spawnSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).stdout.trim();
            if (w) fs.symlinkSync(w, path.join(bin, c));
        }
        fs.writeFileSync(path.join(bin, "ffmpegthumbnailer"), "#!/bin/sh\ntouch \"$TOUCHED\"; exit 1\n", { mode: 0o755 });
        for (const [name, src, w, h] of [["tall.mp4", "color=c=red:s=90x160:d=2", 36, 64], ["short.mp4", "color=c=blue:s=160x90:d=0.4", 64, 36]]) {
            const v = path.join(d, name), out = path.join(d, name + ".jpg");
            const mk = spawnSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", src, "-pix_fmt", "yuv420p", v]);
            assert.equal(mk.status, 0, String(mk.stderr));
            const r = spawnSync("bin/bash", ["-c", '. "$LIB"; sell_frame_of "$1" "$2" 64; echo rc=$?', "bash", name, name + ".jpg"],
                { cwd: d, env: { PATH: bin, LIB: lib, TOUCHED: path.join(d, "touched") }, encoding: "utf8" });
            assert.match(r.stdout, /rc=0/, name + ": " + r.stderr);
            const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", out], { encoding: "utf8" });
            if (p.status === 0) assert.equal(p.stdout.trim(), w + "," + h, name);
            else assert.ok(fs.statSync(out).size > 0);
        }
        assert.ok(!fs.existsSync(path.join(d, "touched")), "ffmpegthumbnailer is not needed any more");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    const thumbs = fs.readFileSync(path.join(__dirname, "..", "services", "Thumbs.qml"), "utf8");
    assert.doesNotMatch(thumbs, /ffmpegthumbnailer/);
    assert.match(thumbs, /sell_frame_of "\$1" "\$2" 480/);
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "packages", "required.txt"), "utf8"), /^ffmpegthumbnailer$/m);
});
