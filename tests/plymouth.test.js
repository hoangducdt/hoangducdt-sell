const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const P = require("../lib/plymouth.js");

const root = path.join(__dirname, "..");

test("frameSequence picks the longest numbered run, numerically sorted", () => {
    const names = ["box.png", "throbber-0001.png", "throbber-0010.png", "throbber-0002.png", "animation-1.png", "animation-2.png", "animation-3.png", "animation-10.png", "lock.png", "notes.txt"];
    assert.deepEqual(P.frameSequence(names), ["animation-1.png", "animation-2.png", "animation-3.png", "animation-10.png"]);
    assert.deepEqual(P.frameSequence(["frame-0.png", "frame-1.png", "frame-2.png"]), ["frame-0.png", "frame-1.png", "frame-2.png"]);
    // a single numbered file is not an animation
    assert.deepEqual(P.frameSequence(["logo.png", "progress-1.png"]), []);
    assert.deepEqual(P.frameSequence([]), []);
});

test("parseThemes reads the lister output into themes with frames + a still", () => {
    const out = "current\tcachyos\n"
        + "theme\tcachyos\n" + "png\tcachyos\tanimation-01.png\n" + "png\tcachyos\tanimation-00.png\n" + "png\tcachyos\tlogo.png\n"
        + "theme\ttext\n"
        + "theme\tspinner\n" + "png\tspinner\twatermark.png\n" + "png\tspinner\tthrobber-01.png\n" + "png\tspinner\tthrobber-02.png\n";
    const r = P.parseThemes(out, "/t");
    assert.equal(r.current, "cachyos");
    assert.deepEqual(r.themes.map(t => t.name), ["cachyos", "text", "spinner"]);
    assert.deepEqual(r.themes[0].frames, ["/t/cachyos/animation-00.png", "/t/cachyos/animation-01.png"]);
    assert.equal(r.themes[0].preview, "/t/cachyos/animation-00.png");
    assert.deepEqual(r.themes[1].frames, []);
    assert.equal(r.themes[1].preview, "");
    assert.equal(r.themes[2].preview, "/t/spinner/watermark.png");   // a still that names itself a background/watermark wins
    assert.equal(r.themes[2].frames.length, 2);
});

test("video options normalize + frame count", () => {
    const o = P.normalizeVideo({ seconds: 99, width: 333, fps: 7, source: "x", loop: "no" });
    assert.equal(o.seconds, 10);
    assert.equal(o.width, 960);
    assert.equal(o.fps, 20);
    assert.equal(o.source, "wallpaper");
    assert.equal(o.loop, true);
    assert.deepEqual(P.normalizeVideo(undefined), P.normalizeVideo(P.VIDEO_DEFAULTS));
    assert.equal(P.frameCount({ seconds: 4, fps: 20 }), 80);
    // rough size estimate grows with width² and frame count
    assert.ok(P.estimateMB({ seconds: 4, fps: 20, width: 1280 }) > P.estimateMB({ seconds: 4, fps: 20, width: 960 }));
    assert.ok(P.estimateMB({ seconds: 8, fps: 20, width: 960 }) > P.estimateMB({ seconds: 4, fps: 20, width: 960 }));
});

test("theme files: .plymouth points at the script, script knows N/fps/loop", () => {
    const pf = P.plymouthFile();
    assert.match(pf, /^\[Plymouth Theme\]/m);
    assert.match(pf, /^ModuleName=script$/m);
    assert.match(pf, /^ImageDir=\/usr\/share\/plymouth\/themes\/hoangducdt-video$/m);
    assert.match(pf, /^ScriptFile=\/usr\/share\/plymouth\/themes\/hoangducdt-video\/hoangducdt-video\.script$/m);
    const s = P.videoScript({ frames: 80, fps: 20, loop: false });
    assert.match(s, /^N = 80;$/m);
    assert.match(s, /^FPS = 20;$/m);
    assert.match(s, /^LOOP = 0;$/m);
    assert.match(s, /Plymouth\.SetRefreshFunction\(refresh\);/);
    assert.match(s, /Plymouth\.SetDisplayPasswordFunction\(/);      // LUKS prompt stays usable
    assert.match(s, /Image\("frame-" \+ f \+ "\.png"\)/);
    // the script language has no %: modulo is written out
    assert.doesNotMatch(s.replace(/#.*$/gm, ""), /%/);
    // balanced braces/parens
    for (const [a, b] of [["{", "}"], ["(", ")"]]) assert.equal(s.split(a).length, s.split(b).length, a + b);
});

test("plymouth-video.sh build → files + frames; install into an isolated tree", { skip: spawnSync("which", ["ffmpeg"]).status !== 0 }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ply-"));
    const vid = path.join(tmp, "in put.mp4");
    let r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-t", "2", vid]);
    assert.equal(r.status, 0, String(r.stderr));
    const stage = path.join(tmp, "stage", "hoangducdt-video");
    const themes = path.join(tmp, "themes");
    const env = { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: "true" };
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), ...a], { encoding: "utf8", env });
    try {
        r = run("build", vid, stage, "1", "160", "10", P.plymouthFile(), P.videoScript({ frames: 10, fps: 10, loop: true }));
        assert.equal(r.status, 0, r.stderr);
        const files = fs.readdirSync(stage);
        assert.ok(files.includes("hoangducdt-video.plymouth"));
        assert.ok(files.includes("hoangducdt-video.script"));
        assert.ok(files.includes("frame-0.png"));
        assert.equal(P.frameSequence(files).length, 10);
        assert.match(r.stdout, /^frames\t10$/m);
        assert.match(r.stdout, /^bytes\t\d+$/m);
        // the script's N is rewritten to the real frame count
        assert.match(fs.readFileSync(path.join(stage, "hoangducdt-video.script"), "utf8"), /^N = 10;$/m);

        r = run("install", stage);
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.existsSync(path.join(themes, "hoangducdt-video", "frame-9.png")));
        // refuses a dir without the theme file, and a symlinked stage
        assert.notEqual(run("install", tmp).status, 0);
        const link = path.join(tmp, "l", "hoangducdt-video");
        fs.mkdirSync(path.dirname(link)); fs.symlinkSync(stage, link);
        assert.notEqual(run("install", link).status, 0);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("config defaults match lib/plymouth.js VIDEO_DEFAULTS", () => {
    const { DEFAULTS } = require("../lib/defaults.js");
    assert.deepEqual(DEFAULTS.bootSplash.video, P.VIDEO_DEFAULTS);
});

test("plymouth-video.sh list prints themes + pngs and exits 0", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-plyl-"));
    try {
        for (const [t, files] of [["a", ["a.plymouth", "x-1.png", "x-2.png"]], ["text", ["text.plymouth", "readme"]], ["broken", ["nothing"]]]) {
            fs.mkdirSync(path.join(tmp, t));
            for (const f of files) fs.writeFileSync(path.join(tmp, t, f), "");
        }
        const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "list"], { encoding: "utf8", env: { ...process.env, PLYMOUTH_THEMES_DIR: tmp, PLYMOUTH_SET_DEFAULT: "echo" } });
        assert.equal(r.status, 0, r.stderr);     // a theme without PNGs last must not make the exit code non-zero
        const p = P.parseThemes(r.stdout, tmp);
        assert.deepEqual(p.themes.map(t => t.name).sort(), ["a", "text"]);
        assert.equal(p.themes.find(t => t.name === "a").frames.length, 2);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("review: bullet is in the boot font, prompt has a backdrop, every head is covered", () => {
    const s = P.videoScript({ frames: 10, fps: 20, loop: true });
    assert.doesNotMatch(s, /●/);                       // U+25CF isn't in NotoSans (plymouth-font-file Sans)
    assert.match(s, /•/);
    assert.match(s, /Image\("prompt-bg\.png"\)/);
    assert.match(s, /Window\.GetWidth\(i\)/);          // one sprite per display, not only the smallest
    assert.match(s, /Window\.GetX\(i\)/);
});

test("review: parseThemes takes the installed video fps and a cache-busting revision", () => {
    const out = "current\thoangducdt-video\ntheme\thoangducdt-video\nfps\thoangducdt-video\t30\npng\thoangducdt-video\tframe-0.png\npng\thoangducdt-video\tframe-1.png\npng\thoangducdt-video\tprompt-bg.png\n";
    const t = P.parseThemes(out, "/t", 3).themes[0];
    assert.equal(t.fps, 30);
    assert.deepEqual(t.frames, ["/t/hoangducdt-video/frame-0.png?v=3", "/t/hoangducdt-video/frame-1.png?v=3"]);
    assert.equal(P.parseThemes("theme\ta\npng\ta\tx-1.png\npng\ta\tx-2.png\n", "/t").themes[0].frames[0], "/t/a/x-1.png");
    assert.equal(P.parseThemes("theme\ta\n", "/t").themes[0].fps, 0);
});

test("review: size limit + error kinds for the script's exit codes", () => {
    assert.ok(P.tooBig({ seconds: 10, fps: 30, width: 1280 }));
    assert.ok(!P.tooBig(P.VIDEO_DEFAULTS));
    assert.equal(P.errorKind(10), "noVideo");
    assert.equal(P.errorKind(11), "ffmpeg");
    assert.equal(P.errorKind(12), "tooBig");
    assert.equal(P.errorKind(13), "noSpace");
    assert.equal(P.errorKind(14), "notBuilt");
    assert.equal(P.errorKind(126), "cancelled");
    assert.equal(P.errorKind(127), "denied");
    assert.equal(P.errorKind(1), "error");
});

test("review: build remembers its key; install writes .plymouth itself, copies only frames + script, enforces limits", { skip: spawnSync("which", ["ffmpeg"]).status !== 0 }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ply2-"));
    const vid = path.join(tmp, "v.mp4");
    spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-t", "1", vid]);
    const stage = path.join(tmp, "s", "hoangducdt-video"), themes = path.join(tmp, "themes"), boot = path.join(tmp, "boot");
    fs.mkdirSync(boot);
    const env = { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: "true", PLYMOUTH_BOOT_DIR: boot };
    const run = (e, ...a) => spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), ...a], { encoding: "utf8", env: { ...env, ...e } });
    try {
        let r = run({}, "build", vid, stage, "1", "160", "10", P.plymouthFile(), P.videoScript({ frames: 10, fps: 10, loop: true }), "KEY-1");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.existsSync(path.join(stage, "prompt-bg.png")));
        r = run({}, "built", stage);
        assert.match(r.stdout, /^key\tKEY-1$/m);
        assert.match(r.stdout, /^frames\t10$/m);
        assert.equal(run({}, "built", path.join(tmp, "nope", "hoangducdt-video")).status, 14);

        // tamper: ImageDir=/etc in the user-written file + a stray file
        fs.writeFileSync(path.join(stage, "hoangducdt-video.plymouth"), "[Plymouth Theme]\nModuleName=script\n[script]\nImageDir=/etc\n");
        fs.writeFileSync(path.join(stage, "stray.txt"), "x");
        r = run({}, "install", stage);
        assert.equal(r.status, 0, r.stderr);
        const inst = path.join(themes, "hoangducdt-video");
        assert.match(fs.readFileSync(path.join(inst, "hoangducdt-video.plymouth"), "utf8"), /^ImageDir=\/usr\/share\/plymouth\/themes\/hoangducdt-video$/m);
        assert.ok(!fs.existsSync(path.join(inst, "stray.txt")));
        assert.ok(fs.existsSync(path.join(inst, "frame-9.png")) && fs.existsSync(path.join(inst, "prompt-bg.png")));

        // list reports the installed fps
        assert.match(run({}, "list").stdout, /^fps\thoangducdt-video\t10$/m);

        assert.equal(run({ PLYMOUTH_MAX_BYTES: "10" }, "install", stage).status, 12);
        assert.equal(run({ PLYMOUTH_MIN_FREE_FACTOR: "999999999" }, "install", stage).status, 13);
        assert.equal(run({}, "build", path.join(tmp, "missing.mp4"), stage, "1", "160", "10", "", "", "k").status, 10);
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("install: a failed initramfs rebuild puts the previous theme back — files and default (audit R1#17)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ply3-"));
    try {
        const themes = path.join(tmp, "themes"), stage = path.join(tmp, "s", "hoangducdt-video"), log = path.join(tmp, "calls");
        fs.mkdirSync(stage, { recursive: true });
        fs.writeFileSync(path.join(stage, "hoangducdt-video.script"), "FPS = 10;\n");
        fs.writeFileSync(path.join(stage, "frame-0.png"), "PNG");
        fs.mkdirSync(path.join(themes, "hoangducdt-video"), { recursive: true });
        fs.writeFileSync(path.join(themes, "hoangducdt-video", "frame-0.png"), "OLD");
        // the default setter: prints the current theme; -R hoangducdt-video fails (no space in /boot)
        const fake = path.join(tmp, "setdef");
        fs.writeFileSync(fake, `#!/bin/sh\necho "$*" >> "${log}"\n[ $# -eq 0 ] && { echo bgrt; exit 0; }\n[ "$2" = hoangducdt-video ] && exit 1\nexit 0\n`, { mode: 0o755 });
        const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8", env: { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: fake, PLYMOUTH_BOOT_DIR: path.join(tmp, "noboot") } });
        assert.equal(r.status, 15, r.stderr);
        assert.match(fs.readFileSync(log, "utf8"), /-R bgrt/);
        assert.equal(fs.readFileSync(path.join(themes, "hoangducdt-video", "frame-0.png"), "utf8"), "OLD");
        // audit 4 R1#M4: putting the previous one back fails too → 16 and said (was rc 1 with no word)
        fs.writeFileSync(fake, `#!/bin/sh\necho "$*" >> "${log}"\n[ $# -eq 0 ] && { echo bgrt; exit 0; }\nexit 1\n`, { mode: 0o755 });
        const r2 = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8", env: { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: fake, PLYMOUTH_BOOT_DIR: path.join(tmp, "noboot") } });
        assert.equal(r2.status, 16, r2.stderr);
        assert.match(r2.stderr, /bgrt/);
        assert.equal(P.errorKind(16), "restoreFailed");
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

// audit 6 R2#L1: the "built theme" check ran on the user's folder before the copy; what reaches the
// root-owned copy (regular files only) can differ — a symlinked / swapped frame-0.png or script
// passed the check, was left out of the copy, and an empty theme was made the default.
test("install: the built-theme check is made again on the root-owned copy (exit 14)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ply4-"));
    try {
        const themes = path.join(tmp, "themes"), stage = path.join(tmp, "s", "hoangducdt-video"), log = path.join(tmp, "calls");
        fs.mkdirSync(stage, { recursive: true });
        fs.writeFileSync(path.join(tmp, "real.png"), "PNG");
        fs.writeFileSync(path.join(stage, "hoangducdt-video.script"), "FPS = 10;\n");
        fs.symlinkSync(path.join(tmp, "real.png"), path.join(stage, "frame-0.png"));
        const fake = path.join(tmp, "setdef");
        fs.writeFileSync(fake, `#!/bin/sh\necho "$*" >> "${log}"\n[ $# -eq 0 ] && { echo bgrt; exit 0; }\nexit 0\n`, { mode: 0o755 });
        const r = spawnSync("bash", [path.join(root, "scripts/plymouth-video.sh"), "install", stage], { encoding: "utf8", env: { ...process.env, PLYMOUTH_THEMES_DIR: themes, PLYMOUTH_SET_DEFAULT: fake, PLYMOUTH_BOOT_DIR: path.join(tmp, "noboot") } });
        assert.equal(r.status, 14, r.stderr);
        assert.ok(!fs.existsSync(log) || !/-R/.test(fs.readFileSync(log, "utf8")), "no theme made the default");
        assert.ok(!fs.existsSync(path.join(themes, "hoangducdt-video")));
    } finally { fs.rmSync(tmp, { recursive: true }); }
});
