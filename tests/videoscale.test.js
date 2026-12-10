const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const hasFfmpeg = spawnSync("which", ["ffmpeg"]).status === 0;

function make(file, w, h) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `testsrc=size=${w}x${h}:rate=10`, "-t", "1", "-pix_fmt", "yuv420p", file]);
    assert.equal(r.status, 0, String(r.stderr));
}
function dims(file) {
    const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
    return r.stdout.trim();
}
const run = (...a) => spawnSync("bash", [path.join(root, "scripts/video-scale.sh"), ...a], { encoding: "utf8", env: { ...process.env, VIDEO_SCALE_ENCODER: "libx264" } });

test("video-scale.sh: downscales to the screen (cover + crop), keeps smaller videos as a link, caches", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs-"));
    try {
        const big = path.join(tmp, "big video.mp4"), small = path.join(tmp, "small.mp4");
        make(big, 640, 360);
        make(small, 320, 180);

        // 640x360 on a 320x180 screen → real 320x180 copy
        const o1 = path.join(tmp, "out", "a.mp4");
        let r = run(big, o1, "320", "180");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.lstatSync(o1).isSymbolicLink());
        assert.equal(dims(o1), "320,180");

        // other aspect: covers the screen exactly (no letterbox, no panscan needed)
        const o2 = path.join(tmp, "out", "b.mp4");
        assert.equal(run(big, o2, "300", "200").status, 0);
        assert.equal(dims(o2), "300,200");

        // a video not larger than the screen (here: would need upscaling) → link to the original
        const o3 = path.join(tmp, "out", "c.mp4");
        assert.equal(run(small, o3, "640", "360").status, 0);
        assert.ok(fs.lstatSync(o3).isSymbolicLink());
        assert.equal(fs.readlinkSync(o3), small);
        // within 10% of the screen → also the original (re-encoding would only lose quality)
        const o4 = path.join(tmp, "out", "d.mp4");
        assert.equal(run(small, o4, "300", "170").status, 0);
        assert.ok(fs.lstatSync(o4).isSymbolicLink());

        // cached: a second run doesn't re-encode (same file; a new copy is a new inode)
        const ino = fs.statSync(o1).ino;
        assert.equal(run(big, o1, "320", "180").status, 0);
        assert.equal(fs.statSync(o1).ino, ino);
        // the source changed → remade
        fs.utimesSync(big, new Date(), new Date(Date.now() + 5000));
        assert.equal(run(big, o1, "320", "180").status, 0);
        assert.notEqual(fs.statSync(o1).ino, ino);

        // failures leave nothing behind
        const o5 = path.join(tmp, "out", "e.mp4");
        assert.notEqual(run(path.join(tmp, "missing.mp4"), o5, "320", "180").status, 0);
        assert.ok(!fs.existsSync(o5) && !fs.readdirSync(path.dirname(o5)).some(f => f.startsWith("e.mp4")));
        assert.notEqual(run(big, o5, "0", "x").status, 0);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

// mpvpaper deadlocks when SIGTERM arrives in its first ~0.5 s (CUDA hwdec init; reproduced:
// TERM after 0.3 s → hangs 3/3, after 0.6 s → exits 3/3). Background never stops it earlier
// than MPV_MIN_UPTIME after start, and SIGKILLs it if it hasn't exited MPV_KILL_AFTER later.
test("mpvStopDelay: stops wait until mpvpaper has been up long enough", () => {
    const W = require("../lib/wallpaper.js");
    assert.ok(W.MPV_MIN_UPTIME >= 1000);
    assert.ok(W.MPV_KILL_AFTER >= 2000);
    assert.equal(W.mpvStopDelay(10000, 10100), W.MPV_MIN_UPTIME - 100);   // just started → wait
    assert.equal(W.mpvStopDelay(10000, 10000 + W.MPV_MIN_UPTIME), 0);
    assert.equal(W.mpvStopDelay(10000, 20000), 0);                         // long running → now
    assert.equal(W.mpvStopDelay(0, 5), 0);                                  // never started
});

// mpvpaper restart state machine: whatever the order of events, it ends with exactly the wanted
// command running, never stops a process younger than MPV_MIN_UPTIME, and kills a stuck one.
const Wm = require("../lib/wallpaper.js");
function sim() {
    let st = Wm.mpvInit(), now = 1000, tick = null;
    const log = [];
    const proc = { alive: false, cmd: null, termAt: 0, hangs: false };
    function apply(r) {
        st = r.state;
        for (const a of r.actions) {
            log.push(a.type + (a.cmd ? ":" + a.cmd : ""));
            if (a.type === "start") { proc.alive = true; proc.cmd = a.cmd; proc.termAt = 0; proc.startedAt = now; }
            if (a.type === "stop") { assert.ok(now - proc.startedAt >= Wm.MPV_MIN_UPTIME, "stopped too early"); proc.termAt = now; }
            if (a.type === "kill") { proc.alive = false; apply(Wm.mpvStep(st, { type: "exited", now })); }
            if (a.type === "tick") tick = now + a.ms;
        }
    }
    return {
        want(cmd) { apply(Wm.mpvStep(st, { type: "want", cmd, now })); },
        advance(ms) {
            const end = now + ms;
            while (now < end) {
                now += 50;
                if (proc.alive && proc.termAt && !proc.hangs && now - proc.termAt >= 300) { proc.alive = false; apply(Wm.mpvStep(st, { type: "exited", now })); }
                if (tick !== null && now >= tick) { tick = null; apply(Wm.mpvStep(st, { type: "tick", now })); }
            }
        },
        proc, log, get state() { return st; }
    };
}

test("mpvStep: simple start, then a change waits for the minimum uptime", () => {
    const s = sim();
    s.want("A");
    assert.deepEqual(s.log, ["start:A"]);
    s.advance(200);
    s.want("B");                       // A is 0.2 s old: the stop is deferred
    assert.ok(!s.log.includes("stop"));
    s.advance(3000);
    assert.equal(s.proc.cmd, "B");
    assert.ok(s.proc.alive);
});

test("mpvStep: rapid A→B→A→B ends on B; A→B→A ends on A without a needless restart", () => {
    const s = sim();
    s.want("A"); s.advance(5000);
    s.want("B"); s.advance(100); s.want("A"); s.advance(100); s.want("B");
    s.advance(5000);
    assert.equal(s.proc.cmd, "B"); assert.ok(s.proc.alive);

    const t = sim();
    t.want("A"); t.advance(200);
    t.want("B"); t.advance(100); t.want("A");   // stop still only scheduled → cancelled
    t.advance(5000);
    assert.equal(t.proc.cmd, "A");
    assert.deepEqual(t.log.filter(x => x.startsWith("start")), ["start:A"]);
});

test("mpvStep: a process that ignores SIGTERM is killed, then the wanted one starts", () => {
    const s = sim();
    s.want("A"); s.advance(5000);
    s.proc.hangs = true;
    s.want("B");
    s.advance(Wm.MPV_KILL_AFTER + 500);
    assert.ok(s.log.includes("kill"));
    assert.equal(s.proc.cmd, "B"); assert.ok(s.proc.alive);
});

test("mpvStep: want(null) stops it; an unexpected exit restarts the wanted command", () => {
    const s = sim();
    s.want("A"); s.advance(5000);
    s.want(null); s.advance(1000);
    assert.ok(!s.proc.alive);
    s.want("A"); s.advance(100);
    assert.ok(s.proc.alive);
    // crash
    s.proc.alive = false;
    s.advance(10);
    s.want("A");                       // nothing changes in what is wanted…
    const r = Wm.mpvStep(s.state, { type: "exited", now: 99999 });   // …but the exit restarts it
    assert.deepEqual(r.actions.map(a => a.type), ["start"]);
});

test("mpvRevealDelay: the video shows once the wanted process has run 1.2 s, however it got there", () => {
    const st = { wanted: ["A"], running: true, cmd: ["A"], startedAt: 1000, stopSentAt: 0 };
    assert.equal(Wm.mpvRevealDelay(st, true, 1000), Wm.MPV_REVEAL_AFTER);     // just started → wait
    assert.equal(Wm.mpvRevealDelay(st, true, 1500), Wm.MPV_REVEAL_AFTER - 500);
    assert.equal(Wm.mpvRevealDelay(st, true, 9000), 0);                        // A→B→A: A long running → show now
    assert.equal(Wm.mpvRevealDelay({ ...st, wanted: ["B"] }, true, 9000), -1); // not the wanted one → still frame
    assert.equal(Wm.mpvRevealDelay({ ...st, stopSentAt: 8000 }, true, 9000), -1);
    assert.equal(Wm.mpvRevealDelay(st, false, 9000), -1);                      // process not running
    assert.equal(Wm.mpvRevealDelay(Wm.mpvInit(), false, 9000), -1);
});

test("scaleTarget: auto = the screen, a height keeps the screen's aspect, source = original", () => {
    assert.deepEqual(Wm.scaleTarget("auto", 2560, 1080), { w: 2560, h: 1080 });
    assert.deepEqual(Wm.scaleTarget(1440, 1920, 1080), { w: 2560, h: 1440 });
    assert.deepEqual(Wm.scaleTarget(720, 2560, 1080), { w: 1706, h: 720 });    // even width
    assert.equal(Wm.scaleTarget("source", 1920, 1080), null);
    assert.deepEqual(Wm.scaleTarget("bogus", 1920, 1080), { w: 1920, h: 1080 });   // unknown → auto
    assert.equal(Wm.scaleTarget("auto", 0, 0), null);
    assert.deepEqual(Wm.RESOLUTIONS, ["auto", 720, 1080, 1440, 2160, "source"]);
});

test("resolutionChoice: old matchScreen=false means source", () => {
    assert.equal(Wm.resolutionChoice(undefined, true), "auto");
    assert.equal(Wm.resolutionChoice(undefined, false), "source");
    assert.equal(Wm.resolutionChoice(1080, false), 1080);
    assert.equal(Wm.resolutionChoice("1440", true), 1440);
    assert.equal(Wm.resolutionChoice(999, true), "auto");
});

test("coverHeight: the height a video has once scaled to cover the screen (options above it are locked)", () => {
    assert.equal(Wm.coverHeight(3840, 2160, 2560, 1080), 1620);   // 4K on ultrawide: cropped to 3840×1620
    assert.equal(Wm.coverHeight(3840, 2160, 1920, 1080), 2160);
    assert.equal(Wm.coverHeight(1920, 1080, 2560, 1080), 810);
    assert.equal(Wm.coverHeight(0, 0, 1920, 1080), 0);
});

test("video-scale.sh: writes the first frame at the screen size (the still that matches mpvpaper's first frame); --probe", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs2-"));
    try {
        const big = path.join(tmp, "big.mp4"), small = path.join(tmp, "small.mp4");
        make(big, 640, 360); make(small, 320, 180);
        const o1 = path.join(tmp, "o", "a.mp4"), o2 = path.join(tmp, "o", "b.mp4");
        assert.equal(run(big, o1, "320", "180").status, 0);
        assert.equal(dims(o1 + ".jpg"), "320,180");
        assert.equal(run(small, o2, "400", "200").status, 0);       // kept as a link: still is cropped to cover too
        assert.ok(fs.lstatSync(o2).isSymbolicLink());
        assert.equal(dims(o2 + ".jpg"), "400,200");
        const st = path.join(tmp, "o", "c.mp4.jpg");
        assert.equal(run("--still", big, st, "200", "200").status, 0);
        assert.equal(dims(st), "200,200");
        const p = run("--probe", big);
        assert.equal(p.status, 0);
        assert.equal(p.stdout.trim(), "640x360");
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("wallpaper.video.resolution survives the config merge for every choice (numbers and strings)", () => {
    const M = require("../lib/merge.js"), { DEFAULTS } = require("../lib/defaults.js");
    for (const v of Wm.RESOLUTIONS) {
        const data = M.deepMerge(DEFAULTS, { wallpaper: { video: { resolution: v } } });
        assert.equal(Wm.resolutionChoice(M.getPath(data, "wallpaper.video.resolution", null), true), v, String(v));
    }
    assert.equal(Wm.resolutionChoice(M.getPath(DEFAULTS, "wallpaper.video.resolution", null), true), "auto");
});

test("resolutionFor: a screen's own choice wins over the global one; it survives the config merge", () => {
    assert.equal(Wm.resolutionFor("DP-1", 1080, { "DP-3": 720 }, true), 1080);
    assert.equal(Wm.resolutionFor("DP-3", 1080, { "DP-3": 720 }, true), 720);
    assert.equal(Wm.resolutionFor("DP-3", null, { "DP-3": "source" }, true), "source");
    assert.equal(Wm.resolutionFor("DP-3", null, { "DP-3": null }, true), "auto");      // cleared → global
    assert.equal(Wm.resolutionFor("DP-3", null, undefined, false), "source");
    const M = require("../lib/merge.js"), { DEFAULTS } = require("../lib/defaults.js");
    const data = M.deepMerge(DEFAULTS, { wallpaper: { video: { resolutionPerScreen: { "DP-1": 1440, "DP-3": "source" } } } });
    const per = M.getPath(data, "wallpaper.video.resolutionPerScreen", {});
    assert.equal(Wm.resolutionFor("DP-1", null, per, true), 1440);
    assert.equal(Wm.resolutionFor("DP-3", null, per, true), "source");
});

test("video-scale.sh: a cache hit refreshes the copy's mtime; --prune drops only copies unused for N days (mtime, not atime: /home is noatime)", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs3-"));
    try {
        const big = path.join(tmp, "big.mp4");
        make(big, 640, 360);
        const dir = path.join(tmp, "c"), o1 = path.join(dir, "a.mp4");
        assert.equal(run(big, o1, "320", "180").status, 0);
        const old = new Date(Date.now() - 40 * 86400e3);
        fs.utimesSync(big, old, old);
        fs.utimesSync(o1, old, old); fs.utimesSync(o1 + ".jpg", old, old);
        assert.equal(run(big, o1, "320", "180").status, 0);            // hit → touched
        assert.ok(Date.now() - fs.statSync(o1).mtimeMs < 60e3);
        assert.ok(Date.now() - fs.statSync(o1 + ".jpg").mtimeMs < 60e3);
        // an old, unused copy and a left-over temp file go; the used one stays
        const stale = path.join(dir, "old-1x1.mp4"), tmpf = path.join(dir, "x.mp4.tmp.AbCd.mp4");
        fs.writeFileSync(stale, "x"); fs.writeFileSync(tmpf, "x");
        fs.utimesSync(stale, old, old);
        const yesterday = new Date(Date.now() - 2 * 86400e3);
        fs.utimesSync(tmpf, yesterday, yesterday);
        const r = run("--prune", dir, "30");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.existsSync(stale));
        assert.ok(!fs.existsSync(tmpf));
        assert.ok(fs.existsSync(o1) && fs.existsSync(o1 + ".jpg"));
        assert.equal(run("--prune", path.join(tmp, "missing"), "30").status, 0);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("video-scale.sh: a source replaced at the same path is noticed even when the copy is a link", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs4-"));
    try {
        const src = path.join(tmp, "v.mp4"), o = path.join(tmp, "o", "a.mp4");
        make(src, 320, 180);
        assert.equal(run(src, o, "320", "180").status, 0);
        assert.ok(fs.lstatSync(o).isSymbolicLink());
        const past = new Date(Date.now() - 3600e3);
        fs.utimesSync(o + ".jpg", past, past);
        fs.rmSync(src); make(src, 640, 360);                            // bigger video, same path
        assert.equal(run(src, o, "320", "180").status, 0);
        assert.ok(!fs.lstatSync(o).isSymbolicLink());
        assert.equal(dims(o), "320,180");
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("video-scale.sh: killing the script also stops its ffmpeg (no orphan writing into the cache)", { skip: !hasFfmpeg || spawnSync("which", ["setpriv"]).status !== 0 }, async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs5-"));
    const { spawn } = require("node:child_process");
    try {
        const src = path.join(tmp, "v.mp4");
        make(src, 640, 360);
        // an encoder that never finishes (the real ffprobe still answers)
        const bin = path.join(tmp, "bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "ffmpeg"), "#!/bin/bash\nwhile :; do sleep 0.1; done\n", { mode: 0o755 });
        const o = path.join(tmp, "o", "a.mp4");
        const p = spawn("bash", [path.join(root, "scripts/video-scale.sh"), src, o, "320", "180"],
            { env: { ...process.env, VIDEO_SCALE_ENCODER: "libx264", PATH: bin + ":" + process.env.PATH } });
        const ff = () => spawnSync("pgrep", ["-f", "--", "bin/ffmpeg .*" + o.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.tmp"], { encoding: "utf8" }).stdout.trim();
        for (let i = 0; i < 50 && !ff(); i++) await new Promise(res => setTimeout(res, 100));
        assert.ok(ff(), "ffmpeg started");
        p.kill("SIGTERM");
        await new Promise(res => setTimeout(res, 600));
        const left = ff();
        if (left) spawnSync("kill", ["-9", ...left.split("\n")]);
        assert.equal(left, "", "ffmpeg gone after the script was killed");
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

// 4.7 LOW (giám sát A): mpvpaper started on the original video, then restarted on the scaled
// copy once the (cached) scale job came back. A quick --check decides first; until it answers
// nothing plays (the still frame stays).
test("scaledPick: wait for the cache check, then the copy (cached) or the original (converting)", () => {
    const W = require("../lib/wallpaper.js");
    assert.equal(W.scaledPick("/v.mp4", "/c.mp4", undefined, undefined), "");
    assert.equal(W.scaledPick("/v.mp4", "/c.mp4", true, undefined), "/c.mp4");
    assert.equal(W.scaledPick("/v.mp4", "/c.mp4", false, undefined), "/v.mp4");
    assert.equal(W.scaledPick("/v.mp4", "/c.mp4", undefined, true), "/c.mp4");
    assert.equal(W.scaledPick("/v.mp4", "/c.mp4", false, false), "/v.mp4");
});
test("video-scale.sh --check: 0 (and touched) for a fresh cached copy, 1 otherwise, never converts", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs4-"));
    try {
        const big = path.join(tmp, "big.mp4");
        make(big, 640, 360);
        const o1 = path.join(tmp, "c", "a.mp4");
        assert.equal(run("--check", big, o1, "320", "180").status, 1);
        assert.ok(!fs.existsSync(o1));
        assert.equal(run(big, o1, "320", "180").status, 0);
        const old = new Date(Date.now() - 40 * 86400e3);
        fs.utimesSync(big, old, old); fs.utimesSync(o1, old, old); fs.utimesSync(o1 + ".jpg", old, old);
        assert.equal(run("--check", big, o1, "320", "180").status, 0);
        assert.ok(Date.now() - fs.statSync(o1).mtimeMs < 60e3);
        // source newer → stale (a few seconds ahead: "now" here and the touch just made can share a
        // timestamp tick, and then the source is not newer — the test failed now and then)
        const newer = new Date(Date.now() + 5000);
        fs.utimesSync(big, newer, newer);
        assert.equal(run("--check", big, o1, "320", "180").status, 1);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

// 5.31.1: a 16:9 video on a 21:9 screen: "contain" keeps the whole frame (bars), "blur" fills the
// bars with the video itself blurred (baked into the copy: nothing extra per frame)
test("video-scale.sh: fit contain / blur keep the whole frame at the screen size; never a link for another aspect", { skip: !hasFfmpeg }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vs-"));
    try {
        const src = path.join(tmp, "v.mp4");
        // a plain light frame: a black bar is the padding, a light one the blurred video
        const r0 = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=0xc0c0c0:size=320x180:rate=10", "-t", "1", "-pix_fmt", "yuv420p", src]);
        assert.equal(r0.status, 0, String(r0.stderr));
        // the screen is wider (21:9) and the video smaller: cover would link the original; contain must not
        for (const fit of ["contain", "blur"]) {
            const out = path.join(tmp, fit + ".mp4");
            const r = run(src, out, "420", "180", fit);
            assert.equal(r.status, 0, r.stderr);
            assert.ok(!fs.lstatSync(out).isSymbolicLink(), fit);
            assert.equal(dims(out), "420,180", fit);
            assert.ok(fs.statSync(out + ".jpg").size > 0, fit + " still");
        }
        // contain: the side bars are black; blur: they are not
        const px = (f, x) => spawnSync("ffmpeg", ["-v", "error", "-i", f, "-vf", `crop=2:2:${x}:90`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout[0];
        assert.ok(px(path.join(tmp, "contain.mp4.jpg"), 5) < 20, "contain bar black");
        assert.ok(px(path.join(tmp, "blur.mp4.jpg"), 5) > 20, "blur bar filled");
        // same aspect as the screen and not larger: still a link (nothing to fit)
        const same = path.join(tmp, "same.mp4");
        assert.equal(run(src, same, "320", "180", "contain").status, 0);
        assert.ok(fs.lstatSync(same).isSymbolicLink());
        // unknown fit → refused
        assert.notEqual(run(src, path.join(tmp, "x.mp4"), "420", "180", "zoom;rm").status, 0);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("video-scale.sh --prune with a size cap: over it, the least recently used copies go first (audit 3 R5#3)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-vsp-")), dir = path.join(tmp, "c");
    try {
        fs.mkdirSync(dir);
        const mb = n => Buffer.alloc(n * 1024 * 1024);
        const now = Date.now() / 1000;
        ["a", "b", "c", "d", "e"].forEach((n, i) => { const f = path.join(dir, n + ".mp4"); fs.writeFileSync(f, mb(1)); fs.utimesSync(f, now - 3600 * (5 - i), now - 3600 * (5 - i)); });
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/video-scale.sh"), "--prune", dir, "30", "3"], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(fs.readdirSync(dir).sort(), ["c.mp4", "d.mp4", "e.mp4"], "the two oldest gone, 3 MB left");
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// R5#P1 (audit 6): a paused mpvpaper still holds ~0.25 GB RAM + ~0.35 GB VRAM per screen. After
// wallpaper.video.releaseAfterMin minutes paused it is stopped (the still frame shows) and started
// again when the video should play.
test("videoRelease: ms until a paused mpvpaper is let go (-1 = keep it)", () => {
    assert.ok(Wm.RELEASE_MINUTES.includes(0) && Wm.RELEASE_MINUTES.includes(Wm.RELEASE_DEFAULT));
    assert.ok(Wm.RELEASE_DEFAULT > 0);
    assert.equal(Wm.videoRelease(0, 10_000, 5), -1);              // not paused
    assert.equal(Wm.videoRelease(1000, 10_000, 0), -1);           // off
    assert.equal(Wm.videoRelease(1000, 1000, 5), 5 * 60_000);
    assert.equal(Wm.videoRelease(1000, 1000 + 60_000, 5), 4 * 60_000);
    assert.equal(Wm.videoRelease(1000, 1000 + 9 * 60_000, 5), 0);
    assert.equal(Wm.videoRelease(1000, 2000, "x"), -1);           // a broken value never releases
    assert.equal(Wm.videoRelease(1000, 2000, -3), -1);
});

test("mpvStep: release (want null) stops a paused mpvpaper, playing again restarts it", () => {
    const s = sim();
    s.want("A"); s.advance(5000);
    s.want(Wm.mpvCommandFor("A", true));   // released
    s.advance(2000);
    assert.equal(s.proc.alive, false);
    assert.equal(Wm.mpvRevealDelay(s.state, false, 0), -1);   // the still frame shows
    s.want(Wm.mpvCommandFor("A", false));
    assert.equal(s.proc.cmd, "A");
    assert.ok(s.proc.alive);
    assert.equal(Wm.mpvCommandFor(null, false), null);
});
