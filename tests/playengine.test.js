const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const E = require("../lib/playengine.js");
const C = require("../lib/playconvert.js");
const { DICT } = require("../lib/i18n.js");
const have = c => spawnSync("sh", ["-c", `command -v ${c}`]).status === 0;
const colors = { surface: "#101010", text: "#eeeeee", primary: "#aaccff", onPrimary: "#001122", outline: "#888888", faint: "#777777" };

test("menu: every label is in all three languages and no line breaks the file's columns", () => {
    const all = E.labels(C.KINDS.map(k => k.label).concat(E.detailNames()));
    assert.deepStrictEqual(all.filter(l => !DICT[l]), []);
    for (const line of E.menuFile(s => s).split("\n").filter(l => l.trim())) assert.match(line, /^\t*[^\t]+(\t[^\t]+)*$/);
});

test("the files Sell writes are accepted by the player itself", { skip: !have("mpv") }, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-play-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const made = E.files({ tr: s => s, font: "Inter", langs: ["vi"], pictures: dir, ytdl: false, colors });
    for (const [name, text] of Object.entries(made)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
    const chain = E.chain({ on: true, pre: 3, gains: [5, 0, 0, 0, 0, 0, 0, 0, 0, -5], level: true, squeeze: true, wide: true });
    const r = spawnSync("mpv", ["--config-dir=" + dir, "--no-terminal", "--terminal=yes", "--vo=null", "--ao=null", "--idle=no", "--keep-open=no", "--msg-level=all=warn", "--af=" + chain, "--length=0.2", "av://lavfi:sine=d=1"], { encoding: "utf8", timeout: 30000, env: { ...process.env, WAYLAND_DISPLAY: "", DISPLAY: "" } });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /unknown|invalid|error|not found|deprecated/i);
});

test("equalizer: off and flat leave the sound alone, wild gains are held, a limiter stops clipping", () => {
    assert.strictEqual(E.chain({ on: false, gains: [9] }), "");
    assert.strictEqual(E.chain({ on: true, pre: 0, gains: new Array(10).fill(0) }), "");
    assert.match(E.chain({ on: true, pre: 0, gains: [99] }), /^@sell:lavfi=\[equalizer=f=60:t=o:w=1:g=20,alimiter=[^\]]+\]$/);
});

test("crop: the picture is cut to the ratio around its centre, one already there is not", () => {
    assert.strictEqual(E.cropOf("4:3", 1920, 1080), "1440x1080+240+0");
    assert.strictEqual(E.cropOf("2.35:1", 1920, 1080), "1920x818+0+131");
    assert.strictEqual(E.cropOf("16:9", 1920, 1080), "");
    assert.strictEqual(E.cropOf("", 1920, 1080), "");
});

test("state: a song with a cover is not a video, a film is; playing needs a file that has not ended", () => {
    const go = list => list.reduce((s, [n, d]) => E.reduce(s, n, d), E.empty());
    assert.strictEqual(go([["track-list", [{ type: "audio", id: 1, selected: true }, { type: "video", id: 1, selected: true, albumart: true }]]]).video, false);
    assert.strictEqual(go([["track-list", [{ type: "video", id: 1, selected: true }]]]).video, true);
    assert.strictEqual(go([["idle-active", false], ["pause", false]]).playing, true);
    assert.strictEqual(go([["idle-active", false], ["pause", false], ["eof-reached", true]]).playing, false);
    assert.strictEqual(go([["loop-file", "inf"], ["loop-playlist", false]]).loop, "one");
    assert.strictEqual(go([["loop-file", "inf"], ["loop-file", false]]).loop, "none");
    assert.deepStrictEqual(go([["playlist", [{ filename: "/a" }, { filename: "/b", current: true }]]]).index, 1);
});

test("messages: only Sell's own requests and known events are heard", () => {
    assert.deepStrictEqual(E.heard('{"event":"client-message","args":["sell","tools","open"]}'), { kind: "ask", verb: "tools", arg: "open" });
    assert.strictEqual(E.heard('{"event":"client-message","args":["other","x"]}'), null);
    assert.deepStrictEqual(E.heard('{"event":"end-file","reason":"error","file_error":"loading failed"}'), { kind: "end", reason: "error", error: "loading failed" });
    assert.strictEqual(E.heard("broken"), null);
});

test("address: network and disc addresses only, never a local path or an option", () => {
    for (const a of ["https://a.b/c.m3u8", "rtsp://cam/1", "dvd://", "smb://nas/phim/a.mkv", "smb://nas/phim/Phim hay.mkv", "cdda://"]) assert.strictEqual(E.address(" " + a + " "), a);
    assert.strictEqual(E.address("www.a.b/c"), "https://www.a.b/c");
    for (const a of ["/etc/passwd", "file:///etc/passwd", "--script=x", "javascript://x", "https://a b", "smb://na s/phim", "smb://nas/a\nb", "memory://x", "edl://x"]) assert.strictEqual(E.address(a), "");
});

test("given: paths and network addresses from the command line, nothing else", () => {
    const env = { SELL_APP_ARGC: "4", SELL_APP_ARG0: "/a b.mkv", SELL_APP_ARG1: "https://a/b.m3u8", SELL_APP_ARG2: "--script=x", SELL_APP_ARG3: "memory://x" };
    assert.deepStrictEqual(E.given(k => env[k]), ["/a b.mkv", "https://a/b.m3u8"]);
});

test("moment: hours, minutes and seconds", () => {
    assert.strictEqual(E.moment("1:02:30"), 3750);
    assert.strictEqual(E.moment("2:05,5"), 125.5);
    assert.strictEqual(E.moment("90"), 90);
    for (const bad of ["", "1:75", "a", "1:2:3:4", "-5"]) assert.strictEqual(E.moment(bad), -1);
});

test("black edges: the last measure is used", () => assert.strictEqual(E.blackEdges("x crop=10:20:0:0\ny crop=1920:800:0:140\n"), "1920x800+0+140"));

test("convert: makes the file, never overwrites one, leaves nothing behind when it fails", { skip: !have("ffmpeg") }, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-convert-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const src = path.join(dir, "bài 'hát'.wav");
    assert.strictEqual(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=d=2", src]).status, 0);
    const go = o => { const a = C.argv({ file: src, dir, kind: "flac", size: 0, from: -1, to: -1, ...o }); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }); };
    const first = go({}), second = go({ from: 0.5, to: 1 });
    assert.strictEqual(first.status, 0, first.stderr);
    assert.ok(first.stdout.split("\n").some(l => (C.progress(l, 2) || {}).part === 1 || (C.progress(l, 2) || {}).part > 0.9));
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ["bài 'hát' (2).flac", "bài 'hát'.flac", "bài 'hát'.wav"].sort());
    assert.ok(second.stdout.includes("(2).flac"));
    fs.writeFileSync(path.join(dir, "hỏng.wav"), "x");
    assert.notStrictEqual(go({ file: path.join(dir, "hỏng.wav") }).status, 0);
    assert.ok(!fs.readdirSync(dir).some(n => n.startsWith(".sell-convert") || n.startsWith("hỏng.f")));
    assert.strictEqual(C.argv({ file: "https://x/a", dir, kind: "flac" }), null);
});

test("app.sh play: a network or disc address reaches the window as it is, a relative name as a full path", t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-app-")), bin = path.join(dir, "bin");
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "qs"), '#!/bin/sh\n[ "$1" = list ] && exit 0\nenv | grep ^SELL_APP_ARG | sort\n', { mode: 0o755 });
    const r = spawnSync("bash", [path.join(__dirname, "..", "scripts", "app.sh"), "play", "rtsp://cam/1", "https://a/b.m3u8", "dvd://", "x.mkv"], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH } });
    assert.deepStrictEqual(r.stdout.trim().split("\n"), ["SELL_APP_ARG0=rtsp://cam/1", "SELL_APP_ARG1=https://a/b.m3u8", "SELL_APP_ARG2=dvd://", "SELL_APP_ARG3=" + dir + "/x.mkv", "SELL_APP_ARGC=4"]);
});

const L = require("../lib/playlan.js");
test("network devices: every fault is translated, a device seen twice is kept once", () => {
    for (const t of Object.values(L.FAULTS)) assert.ok(DICT[t], t);
    const tv = { id: "a", kind: "renderer", name: "TV" };
    assert.deepStrictEqual(L.joined(L.joined([], tv), { ...tv, name: "TV 2" }), [{ ...tv, name: "TV 2" }]);
    assert.deepStrictEqual(L.joined([], { id: "x", kind: "evil", name: "" }), []);
    assert.strictEqual(L.heard('{"t":"x"}'), null);
    assert.ok(L.castable("/a.mkv") && L.castable("https://a/b") && !L.castable("dvd://"));
});

test("shared folder: a mounted one is used as it is, another is mounted without asking for a password", t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-share-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, "gio"), '#!/bin/sh\necho "$@" >> "$LOG"\ncase $1 in mount) [ -n "$BAD" ] && exit 2; : > "$LOG.on" ;; info) [ -e "$LOG.on" ] && echo "local path: /run/gvfs/a b.mkv" ;; esac\n', { mode: 0o755 });
    const go = (url, extra) => { const a = L.shareArgv(url); return spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH, LOG: path.join(dir, "log" + (extra ? "2" : "")), ...extra } }); };
    assert.strictEqual(go("smb://nas/phim/a b.mkv").stdout, "/run/gvfs/a b.mkv\n");
    assert.match(fs.readFileSync(path.join(dir, "log"), "utf8"), /^mount -a -- smb:\/\/nas\/phim$/m);
    assert.strictEqual(go("smb://nas/phim/a.mkv", { BAD: "1" }).status, 3);
    assert.strictEqual(L.shareArgv("https://a/b/c"), null);
});

test("edgesArgv: local paths use file: prefix so colons are not treated as protocols", () => {
    const argv = E.edgesArgv("/tmp/ep:1.mkv", 10);
    assert.strictEqual(argv[argv.indexOf("-i") + 1], "file:/tmp/ep:1.mkv");
    const netArgv = E.edgesArgv("https://example.com/a.m3u8", 0);
    assert.strictEqual(netArgv[netArgv.indexOf("-i") + 1], "https://example.com/a.m3u8");
});

test("app.sh: an ftp address stays an address for the player and the downloads, and is a file name for the rest", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-app-ftp-"));
    try {
        fs.writeFileSync(path.join(dir, "qs"), '#!/bin/sh\n[ "$1" = ipc ] || [ "$1" = list ] && exit 1\nprintf "%s" "$SELL_APP_ARG0"\n', { mode: 0o755 });
        const got = app => spawnSync("bash", [path.join(__dirname, "..", "scripts", "app.sh"), app, "ftp://a/b.mkv"], { cwd: dir, encoding: "utf8", env: { ...process.env, XDG_RUNTIME_DIR: dir, PATH: dir + ":" + process.env.PATH } }).stdout;
        assert.equal(got("play"), "ftp://a/b.mkv");
        assert.equal(got("get"), "ftp://a/b.mkv");
        assert.equal(got("edit"), fs.realpathSync(dir) + "/ftp://a/b.mkv");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("playlist: moving, shuffling and saving", { skip: !have("mpv") }, () => {
    assert.deepStrictEqual([E.moveArgs(1, -1, 3), E.moveArgs(1, 1, 3), E.moveArgs(0, -1, 3), E.moveArgs(2, 1, 3)], [["playlist-move", 1, 0], ["playlist-move", 1, 3], null, null]);
    assert.strictEqual(E.sheet([{ path: "/a b.mp3", title: "Một\nhai" }, { path: "/x\n#y", title: "" }, { path: "https://h/c", title: "" }]), "#EXTM3U\n#EXTINF:-1,Một hai\n/a b.mp3\nhttps://h/c\n");
    assert.strictEqual(E.unlisted([{ path: "/a b.mp3" }, { path: "/x\n#y" }, { path: "/z\rw" }, { path: "" }]), 2);
});

test("delay: whole or part milliseconds, nothing else", () => {
    assert.deepStrictEqual(["-250", "+40", "12,5", "0", "", "x", "1e3", "--1"].map(E.delay), [-0.25, 0.04, 0.0125, 0, 0, null, null, null]);
});

test("camera: only a video device of this machine", () => {
    assert.strictEqual(E.address("v4l2:///dev/video0"), "av://v4l2:/dev/video0");
    assert.strictEqual(E.address("av://v4l2:/dev/video12"), "av://v4l2:/dev/video12");
    for (const bad of ["v4l2:///etc/passwd", "av://lavfi:sine", "v4l2:///dev/video0/../sda", "av://v4l2:/dev/video0 -x"]) assert.strictEqual(E.address(bad), "", bad);
    assert.deepStrictEqual(E.cameras("/dev/video0\tCam: A\n/dev/video2\t\nrác\n"), [{ address: "av://v4l2:/dev/video0", name: "Cam: A" }, { address: "av://v4l2:/dev/video2", name: "/dev/video2" }]);
});

test("details: only what is known is shown", () => {
    assert.deepStrictEqual(E.details({}), []);
    const rows = E.details({ "file-format": "mp3", "file-size": 5 << 20, "audio-codec": "MP3", "audio-params": { samplerate: 44100, "hr-channels": "stereo" }, "audio-bitrate": 320000, "hwdec-current": "no", metadata: { TITLE: "Bài", x: "y" } });
    assert.deepStrictEqual(rows, [["Định dạng tệp", "mp3 · 5.0 MiB"], ["Tiếng", "MP3 · 44.1 kHz · stereo · 320 kb/s"], ["Tên bài", "Bài"]]);
    assert.strictEqual(E.factOf(E.heard(JSON.stringify({ request_id: 100, error: "property unavailable" })).id), "file-format");
    assert.strictEqual(E.factOf(1), "");
});

test("volume: a slider above the video controls and two menu rows", () => {
    const fs = require("node:fs");
    const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const rows = E.menuFile(s => s);
    assert.match(rows, /\n\tTăng âm lượng\tadd volume 5\n\tGiảm âm lượng\tadd volume -5\n/);
    const made = E.styleFiles({ surface: "#111111", text: "#222222", primary: "#333333", onPrimary: "#444444", outline: "#555555", faint: "#666666" });
    assert.equal(made["script-opts/sell_volume.conf"], "surface=#111111\ntext=#222222\nprimary=#333333\nfaint=#666666\n");
    assert.match(made["script-opts/osc.conf"], /^dynamic_margins=yes$/m, "the slider learns from it when the bar is on screen");
    assert.ok(E.startArgv("/d", "/s", {}, "id", "/r/scripts/player-volume.lua")[2].includes('--script="$lua"'));
    assert.match(read("modules/apps/play/Engine.qml"), /Quickshell\.shellDir \+ "\/scripts\/player-volume\.lua"/);
    assert.match(read("scripts/player-volume.lua"), /MAX, SNAP = 56, 200, 4/);
    assert.match(E.confFile({ font: "x", colors: {}, langs: [], pictures: "" }), /volume-max=%3%200/);
});

test("sending HDR to the screen is offered only where the compositor can take it, and says why not", () => {
    const row = hdr => E.menuFile(s => s, hdr).split("\n").find(l => l.includes("Gửi HDR ra màn hình")).trim();
    assert.match(row(true), /^Gửi HDR ra màn hình\tset target-colorspace-hint yes\tchecked=/);
    assert.equal(row(false), "Gửi HDR ra màn hình (niri chưa hỗ trợ)\tignore\tdisabled=true");
});

test("the compositor is asked for a colour protocol; not being able to ask is not a no", async t => {
    const net = require("node:net"), { spawn } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-hdr-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const message = (who, what, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(who, 0); h.writeUInt16LE(what, 4); h.writeUInt16LE(8 + body.length, 6); return Buffer.concat([h, body]); };
    const offer = (n, name) => { const size = name.length + 1, b = Buffer.alloc(8 + Math.ceil(size / 4) * 4 + 4); b.writeUInt32LE(n, 0); b.writeUInt32LE(size, 4); b.write(name, 8); return message(2, 0, b); };
    const ask = async (name, offered) => {
        const server = offered && net.createServer(c => c.once("data", () => {
            const all = Buffer.concat([...offered.map((o, i) => offer(i + 1, o)), message(3, 0, Buffer.alloc(4))]);
            c.write(all.subarray(0, 13)); setTimeout(() => c.write(all.subarray(13)), 20);
        }).on("error", () => {}));
        if (server) await new Promise(r => server.listen(path.join(d, name), r));
        const code = await new Promise(r => spawn(path.join(__dirname, "../scripts/wayland-hdr.py"), { env: { PATH: process.env.PATH, XDG_RUNTIME_DIR: d, WAYLAND_DISPLAY: name } }).on("exit", r));
        if (server) server.close();
        return code;
    };
    assert.equal(await ask("with", ["wl_compositor", "wp_color_manager_v1", "xdg_wm_base"]), 0);
    assert.equal(await ask("without", ["wl_compositor", "xdg_wm_base"]), 1);
    assert.equal(await ask("nobody", null), 2);
});
