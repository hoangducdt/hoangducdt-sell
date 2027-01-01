"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const P = require("../lib/player.js");

test("kindOf: videos, music and the rest", () => {
    assert.equal(P.kindOf("/a/b.MKV"), "video");
    assert.equal(P.kindOf("/a/b.flac"), "music");
    assert.equal(P.kindOf("/a/b.txt"), "");
    for (const d of ["/a/b.iso", "/a/VIDEO_TS/VIDEO_TS.IFO", "/a/BDMV/index.bdmv"]) assert.ok(P.kindOf(d) === "video" && P.isDisc(d), d);
    assert.ok(!P.isDisc("/a/b.mkv") && !P.filters("video").includes("*.iso"));
    assert.equal(P.kindOf("/a/.mp4"), "");
    assert.ok(P.filters("video").includes("*.mp4") && !P.filters("video").includes("*.mp3"));
    assert.ok(P.filters("").includes("*.iso") && !P.filters("video").includes("*.iso"));
    assert.ok(P.filters("").includes("*.mp4") && P.filters("").includes("*.mp3"));
});

test("follow: the end of a file goes on, repeats, wraps or stops as asked", () => {
    assert.equal(P.follow(0, 3, "none"), 1);
    assert.equal(P.follow(2, 3, "none"), -1);
    assert.equal(P.follow(2, 3, "list"), 0);
    assert.equal(P.follow(1, 3, "one"), 1);
    assert.equal(P.follow(-1, 0, "list"), -1);
    assert.deepEqual(["none", "list", "one"].map(P.nextLoop), ["list", "one", "none"]);
});

test("speed: steps through the list from any value and stays inside it", () => {
    assert.equal(P.speedStep(1, 1), 1.25);
    assert.equal(P.speedStep(1, -1), 0.75);
    assert.equal(P.speedStep(1.1, 1), 1.25);
    assert.equal(P.speedStep(1.1, -1), 1);
    assert.equal(P.speedStep(4, 1), 4);
    assert.equal(P.speedStep(0.25, -1), 0.25);
});

test("places: a long file goes on where it was, a short, barely begun or finished one starts over", () => {
    const min = 60000;
    let s = P.loadState("");
    s = P.keepPlace(s, "/a.mkv", 20 * min, 90 * min, 1000);
    assert.equal(P.placeOf(s, "/a.mkv", 90 * min), 20 * min);
    assert.equal(P.placeOf(s, "/a.mkv", 40 * min), 0);
    assert.equal(P.placeOf(s, "/b.mkv", 90 * min), 0);
    assert.equal(P.placeOf(P.keepPlace(s, "/a.mkv", 89 * min, 90 * min, 2000), "/a.mkv", 90 * min), 0);
    assert.equal(P.placeOf(P.keepPlace(s, "/a.mkv", 5000, 90 * min, 2000), "/a.mkv", 90 * min), 0);
    assert.equal(P.placeOf(P.keepPlace(s, "/song.mp3", min, 4 * min, 1), "/song.mp3", 4 * min), 0);
    for (let i = 0; i < P.MAX_PLACES + 20; i++) s = P.keepPlace(s, "/n" + i, 20 * min, 90 * min, 5000 + i);
    assert.equal(Object.keys(s.places).length, P.MAX_PLACES);
    assert.equal(P.placeOf(s, "/a.mkv", 90 * min), 0);
    assert.equal(P.placeOf(s, "/n" + (P.MAX_PLACES + 19), 90 * min), 20 * min);
});

test("state: survives a round trip; a broken or hostile file gives the defaults", () => {
    const s = P.keepPlace({ ...P.loadState(""), volume: 0.4, muted: true, loop: "list" }, "/a\n\"b.mkv", 1200000, 5400000, 7);
    assert.deepEqual(P.loadState(P.saveState(s)), s);
    for (const bad of ["", "{", "[]", "null", '{"v":1,"volume":"x","places":[1],"loop":"evil"}', '{"v":1,"volume":9,"places":{"a":[1,2,3],"/b":["x",2,3],"/c":null}}']) {
        const d = P.loadState(bad);
        assert.ok(d.volume >= 0 && d.volume <= 2, bad);
        assert.equal(d.loop, "none");
        assert.deepEqual(Object.keys(d.places), []);
    }
});

test("coverArgv: a picture inside the song, else cover.jpg beside it, else nothing", t => {
    if (spawnSync("sh", ["-c", "command -v ffmpeg"]).status !== 0) return t.skip("no ffmpeg");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-cover-"));
    try {
        const ff = (...a) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", ...a]).status, 0);
        const plain = path.join(d, "plain:1.mp3"), tagged = path.join(d, "-tagged.mp3"), pic = path.join(d, "p.png"), cache = path.join(d, "cache");
        ff("-f", "lavfi", "-i", "sine=duration=0.2", "file:" + plain);
        ff("-f", "lavfi", "-i", "color=red:size=900x900", "-frames:v", "1", pic);
        ff("-i", "file:" + plain, "-i", pic, "-map", "0:a", "-map", "1:v", "-c:a", "copy", "-disposition:v", "attached_pic", "file:" + tagged);
        const run = f => { const a = P.coverArgv(f, cache); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }).stdout.trim(); };
        assert.equal(run(plain), "");
        const made = run(tagged);
        assert.ok(made.startsWith(cache + "/") && fs.statSync(made).size > 0, made);
        assert.equal(run(tagged), made);
        fs.copyFileSync(pic, path.join(d, "Cover.JPG"));
        assert.ok(run(plain).startsWith(cache + "/"));
        assert.deepEqual(fs.readdirSync(cache).filter(f => !f.endsWith(".jpg")), []);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("trackLabel: the title, the language, or a number", () => {
    assert.equal(P.trackLabel("vie", "Lồng tiếng", 0), "Lồng tiếng · vie");
    assert.equal(P.trackLabel("eng", "", 1), "eng");
    assert.equal(P.trackLabel("", "", 1), "2");
    assert.equal(P.trackLabel("und", "", 0), "1");
});

test("bus commands: only the known ones, with sane numbers", () => {
    assert.deepEqual(P.busCommand('{"do":"seek","to":1500}'), { do: "seek", to: 1500 });
    assert.deepEqual(P.busCommand('{"do":"volume","to":7}'), { do: "volume", to: 1 });
    assert.deepEqual(P.busCommand('{"do":"loop","to":"one"}'), { do: "loop", to: "one" });
    assert.deepEqual(P.busCommand('{"do":"open","to":"file:///a%20b.mp3"}'), { do: "open", to: "/a b.mp3" });
    assert.deepEqual(P.busCommand('{"do":"open","to":"https://a/b.mp3"}'), { do: "open", to: "https://a/b.mp3" });
    for (const bad of ["", "x", "null", '{"do":"evil"}', '{"do":"seek"}', '{"do":"seek","to":"a"}', '{"do":"loop","to":"x"}', '{"do":"open","to":"http://a b"}', '{"do":"open","to":"javascript:x"}', '{"do":"open","to":"file:///%zz"}']) assert.equal(P.busCommand(bad), null, bad);
});

test("dropped: files on this machine only", () => {
    assert.deepEqual(P.dropped(["file:///a%20b.mkv", "https://x/y.mkv", "file://host/z.mkv", "file:///%zz"]), ["/a b.mkv"]);
    assert.deepEqual(P.dropped(null), []);
});

test("app.sh play: songs go to the window already playing music, whichever it is, else a new one opens", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-play-")), root = path.join(__dirname, "..");
    try {
        fs.writeFileSync(path.join(d, "qs"), `#!/bin/sh
case "$1" in
    list) printf '[\\n    {\\n        "id": "a",\\n        "pid": 11,\\n        "shell_id": "b"\\n    },\\n    {\\n        "pid": 22\\n    }\\n]\\n' ;;
    ipc) [ "$7" = "$GONE" ] && exit 1; printf "%s %s %s|" "$3" "$6" "$7" >> "$LOG"; [ "$3" = "$MUSIC" ] && echo ok || echo no ;;
    *) printf "new %s %s %s|" "$SELL_APP_ARGC" "$SELL_APP_ARG0" "$SELL_APP_ARG1" >> "$LOG" ;;
esac
`, { mode: 0o755 });
        const run = (music, ...a) => {
            const log = path.join(d, "log");
            fs.writeFileSync(log, "");
            spawnSync("bash", [path.join(root, "scripts/app.sh"), "play", ...a], { env: { ...process.env, PATH: d + ":" + process.env.PATH, LOG: log, MUSIC: music, GONE: "/gone.mp3", SELL_APP_ARGC: "", SELL_APP_ARG0: "", SELL_APP_ARG1: "" } });
            return fs.readFileSync(log, "utf8");
        };
        assert.equal(run("22", "/a b.mp3", "/c.mp3"), "11 take /a b.mp3|22 take /a b.mp3|22 add /c.mp3|");
        assert.equal(run("", "/a.mp3", "/c.mp3"), "11 take /a.mp3|22 take /a.mp3|new 2 /a.mp3 /c.mp3|");
        assert.equal(run("22"), "new 0  |");
        assert.equal(run("22", "/a.mp3", "/b.mp3", "/gone.mp3", "/d.mp3"), "11 take /a.mp3|22 take /a.mp3|22 add /b.mp3|new 2 /gone.mp3 /d.mp3|");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("bookmarks: kept in order, one for a moment, damaged ones are dropped", () => {
    let l = P.markAt([], 5000.4, " đoạn hay ");
    l = P.markAt(P.markAt(l, 1000, ""), 5000, "mới");
    assert.deepEqual(l, [[1000, ""], [5000, "mới"]]);
    const s = P.withMarks(P.loadState(""), "/a.mkv", l);
    assert.deepEqual(P.marksOf(P.loadState(P.saveState(s)), "/a.mkv"), l);
    assert.deepEqual(P.marksOf(s, "/constructor"), []);
    assert.deepEqual(P.withMarks(s, "/a.mkv", []).marks, {});
    assert.deepEqual(P.loadState('{"v":1,"marks":{"/a":[[1,"x"],["y",2],[-1,"z"]],"/b":3}}').marks, { "/a": [[1, "x"]] });
});

test("a whole folder: songs and films below it, hidden ones left out", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-tree-"));
    try {
        for (const f of ["b/2.mp3", "b/10.mp3", "a.mkv", "x.txt", ".kín/c.mp3", "b/.d.mp3", "c\n/d.mkv", "e\nf.mp3"]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), ""); }
        const a = P.treeArgv(d), out = spawnSync(a[0], a.slice(1), { encoding: "utf8" });
        assert.deepEqual(P.tree(out.stdout, require("../lib/filebrowser.js")._natural || undefined).map(p => path.relative(d, p)).sort(), ["a.mkv", "b/10.mp3", "b/2.mp3", "c\n/d.mkv", "e\nf.mp3"]);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("the music window stays the same window from one track to the next; only a video takes its place", () => {
    const w = require("fs").readFileSync(require("path").join(__dirname, "../modules/apps/play/PlayerWindow.qml"), "utf8");
    assert.match(w, /\n {4}visible: !video && \(wanted === "" \|\| placed \|\| staying \|\| trouble !== ""\)\n {4}onVideoChanged: if \(video\) staying = false\n/);
    assert.doesNotMatch(w, /\n {4}onVisibleChanged:/, "what decides visible must not change because visible did: that is a binding loop");
    assert.match(w, /function stay\(\): void \{ staying = visible && wanted !== ""; \}/);
    assert.match(w, /onOpened: \{ win\.stay\(\); win\.opened = true;[^\n]*win\.placed = false;/);
    assert.match(w, /\n {8}stay\(\);\n {8}trouble = "";\n {8}failed = "";\n {8}placed = false;/);
    assert.match(w, /visible: win\.file !== "" && !win\.video && win\.trouble === "" && \(win\.placed \|\| win\.staying\)/);
});

test("after mpv dies the clock stops, and the next file starts it again with the same sound settings", () => {
    const e = fs.readFileSync(path.join(__dirname, "../modules/apps/play/Engine.qml"), "utf8"), w = fs.readFileSync(path.join(__dirname, "../modules/apps/play/PlayerWindow.qml"), "utf8");
    const fn = (src, name) => { const m = src.match(new RegExp(`\\n {4}function ${name}\\([^)]*\\): \\w+ \\{\\n([\\s\\S]*?)\\n {4}\\}\\n`)); assert.ok(m, name); return m[1]; };
    const E = require("../lib/playengine.js");
    const root = { s: Object.assign(E.empty(), { playing: true, video: true, title: "one" }), gone: false, ready: true, up: true, queue: "old", facts: { a: 1 }, mark: 0, now: () => 5000, place(ms) { this.mark = ms; }, link: { connected: true }, mpv: { running: false } };
    const go = (name, broken) => new Function("root", "E", "broken", `with (root) { ${fn(e, name)} }`)(root, E, broken);
    go("revive");
    assert.equal(root.queue, "old", "a living player is left alone");
    go("halt", false);
    assert.equal(root.s.video, true, "a film closed on purpose must not flash an empty window");
    go("halt", true);
    assert.equal(root.s.video, false, "the window comes back to say why the film stopped");
    assert.deepEqual([root.gone, root.link.connected, root.s.playing, root.s.title, root.mark], [true, false, false, "one", 5000]);
    root.mpv.running = false;
    go("revive");
    assert.deepEqual([root.gone, root.ready, root.up, root.queue, root.s.title, root.mark, root.mpv.running], [false, false, false, "", E.empty().title, 0, true]);
    assert.match(e, /onExited: code => \{ root\.halt\(code !== 0\); root\.died\(/);
    const open = fn(w, "openAll");
    assert.ok(open.indexOf("remember();") < open.indexOf("if (core.gone) {"), "the old place is saved before the state is emptied");
    assert.match(open, /if \(core\.gone\) \{ const st = P\.loadState\(store\.text\(\)\); opened = false; core\.revive\(\); tune\(st\); \}/);
    assert.match(fn(w, "tune"), /"volume"[\s\S]*"mute"[\s\S]*"loop-file"[\s\S]*"af"/);
    assert.match(w, /eq = st\.eq;\n {8}tune\(st\);\n {8}restored = true;/);
    assert.match(fn(w, "remember"), /^ {8}if \(!restored \|\| !core\.ready\) return;/, "before mpv answers, its defaults must not replace the saved volume");
    assert.match(w, /if \(core\.gone\) win\.openAll\(\[path\]\);\n {12}else core\.run\(\["loadfile", path, "append"\]\);/);
    assert.match(fn(w, "append"), /if \(core\.gone \|\| s\.idle && list\.length === 0\) \{ openAll\(media\); return; \}/);
});
