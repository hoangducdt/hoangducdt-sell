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
    assert.equal(P.kindOf("/a/.mp4"), "");
    assert.ok(P.filters("video").includes("*.mp4") && !P.filters("video").includes("*.mp3"));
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
        assert.ok(d.volume >= 0 && d.volume <= 1, bad);
        assert.equal(d.loop, "none");
        assert.deepEqual(Object.keys(d.places), []);
    }
});

test("subtitles: SRT with a BOM, CRLF, tags, a missing number and a bad block", () => {
    const c = P.parseSubs("\ufeff1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Xin</i> <b>chào</b> <font color=red>a & b < c</font>\r\n\r\n00:01:00.5 --> 00:01:01,5 X1:1\nhai\ndòng\n\n3\nnonsense\n\n4\n00:00:09,000 --> 00:00:08,000\nback\n", "srt");
    assert.deepEqual(c.map(x => [x.from, x.to, x.text]), [[1000, 2500, "<i>Xin</i> <b>chào</b> a &amp; b &lt; c"], [60500, 61500, "hai<br>dòng"]]);
});

test("subtitles: WebVTT header, notes, styles, hourless times and voices", () => {
    const c = P.parseSubs("WEBVTT - x\n\nNOTE\nnot shown\n\nSTYLE\n::cue{}\n\nid\n01:02.250 --> 01:03.000 line:0\n<v Bob>Hi <c.y>there</c>\n", "vtt");
    assert.deepEqual(c.map(x => [x.from, x.to, x.text]), [[62250, 63000, "Hi there"]]);
});

test("subtitles: ASS follows Format, keeps commas, drops drawings and override codes", () => {
    const c = P.parseSubs("[Script Info]\n[V4+ Styles]\nFormat: Name\n[Events]\nFormat: Layer, Start, End, Style, Text\n"
        + "Dialogue: 0,0:00:05.10,0:00:06.00,D,{\\an8\\i1}Một, hai{\\i0}\\Nba\\hbốn\nComment: 0,0:00:01.00,0:00:02.00,D,no\n"
        + "Dialogue: 0,0:00:01.00,0:00:02.00,D,{\\p1}m 0 0 l 1 1{\\p0}\nDialogue: 0,0:00:01.00,0:00:02.00,D,<script>\n", "ass");
    assert.deepEqual(c.map(x => [x.from, x.to, x.text]), [[1000, 2000, "&lt;script&gt;"], [5100, 6000, "<i>Một, hai</i><br>ba\u00a0bốn"]]);
});

test("cueAt: overlapping lines show together, with a delay, and a long line under many short ones is still found", () => {
    const cues = P.parseSubs("00:00:00,000 --> 00:10:00,000\nlong\n\n" + Array.from({ length: 300 }, (_, i) => `00:0${Math.floor((i + 1) / 60)}:${String((i + 1) % 60).padStart(2, "0")},000 --> 00:0${Math.floor((i + 1) / 60)}:${String((i + 1) % 60).padStart(2, "0")},500\ns${i}`).join("\n\n"), "srt");
    assert.equal(cues.length, 301);
    assert.equal(P.cueAt(cues, 300200, 0), "long<br>s299");
    assert.equal(P.cueAt(cues, 300700, 0), "long");
    assert.equal(P.cueAt(cues, 300700, 500), "long<br>s299");
    assert.equal(P.cueAt(cues, 700000, 0), "");
    assert.equal(P.cueAt([], 5, 0), "");
});

test("subsFor: files named after the video, the plain name first", () => {
    const list = ["/v/film.en.srt", "/v/film.srt", "/v/film2.srt", "/v/other.ass", "/v/FILM.vi.ass", "/v/film.txt"];
    assert.deepEqual(P.subsFor("/v/film.mkv", list).map(s => [s.path, s.label]), [["/v/film.srt", "film.srt"], ["/v/film.en.srt", "en.srt"], ["/v/FILM.vi.ass", "vi.ass"]]);
    assert.deepEqual(P.subsFor("", list), []);
});

test("subsArgv: UTF-8, UTF-16 and an old code page all come out as UTF-8", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-subs-"));
    try {
        const read = (bytes, page) => {
            const f = path.join(d, "a -b.srt");
            fs.writeFileSync(f, bytes);
            const a = P.subsArgv(f, page);
            return spawnSync(a[0], a.slice(1), { encoding: "utf8" });
        };
        assert.equal(read("chào\n", "vi").stdout, "chào\n");
        assert.equal(read(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("chào\n", "utf16le")]), "vi").stdout, "chào\n");
        assert.equal(read(Buffer.from([0x63, 0xe9, 0x0a]), "en").stdout, "cé\n");
        assert.equal(read(Buffer.from([0xc4, 0xe3, 0x0a]), "zh").stdout, "你\n");
        const gone = P.subsArgv(path.join(d, "none.srt"), "en");
        assert.notEqual(spawnSync(gone[0], gone.slice(1)).status, 0);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("subsArgv: a device, a pipe or a huge file named like a subtitle is refused at once", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-subs-"));
    try {
        fs.symlinkSync("/dev/zero", path.join(d, "zero.srt"));
        spawnSync("mkfifo", [path.join(d, "pipe.srt")]);
        spawnSync("truncate", ["-s", "3G", path.join(d, "huge.srt")]);
        for (const f of ["zero.srt", "pipe.srt", "huge.srt"]) {
            const a = P.subsArgv(path.join(d, f), "vi"), r = spawnSync(a[0], a.slice(1), { timeout: 3000 });
            assert.equal(r.signal, null, f);
            assert.notEqual(r.status, 0, f);
            assert.equal(r.stdout.length, 0, f);
        }
    } finally { fs.rmSync(d, { recursive: true }); }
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
    for (const bad of ["", "x", "null", '{"do":"evil"}', '{"do":"seek"}', '{"do":"seek","to":"a"}', '{"do":"loop","to":"x"}', '{"do":"open","to":"http://a/b"}', '{"do":"open","to":"file:///%zz"}']) assert.equal(P.busCommand(bad), null, bad);
});

test("problem: a missing file and one nobody can read are told apart", () => {
    assert.equal(P.problem(1, false), "missing");
    assert.equal(P.problem(1, true), "unreadable");
    assert.equal(P.problem(2, true), "unreadable");
    assert.equal(P.problem(3, true), "other");
});

test("langKey: every language name has its translations, an unknown one stays", () => {
    const { DICT } = require("../lib/i18n.js");
    for (const n of Object.keys(P.LANGS)) assert.ok(DICT[P.langKey(n)], n);
    assert.equal(P.langKey("Klingon"), "Klingon");
    assert.equal(P.langKey("constructor"), "constructor");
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
            spawnSync("bash", [path.join(root, "scripts/app.sh"), "play", ...a], { env: { ...process.env, PATH: d + ":" + process.env.PATH, LOG: log, MUSIC: music, GONE: "/gone.mp3" } });
            return fs.readFileSync(log, "utf8");
        };
        assert.equal(run("22", "/a b.mp3", "/c.mp3"), "11 take /a b.mp3|22 take /a b.mp3|22 add /c.mp3|");
        assert.equal(run("", "/a.mp3", "/c.mp3"), "11 take /a.mp3|22 take /a.mp3|new 2 /a.mp3 /c.mp3|");
        assert.equal(run("22"), "new 0  |");
        assert.equal(run("22", "/a.mp3", "/b.mp3", "/gone.mp3", "/d.mp3"), "11 take /a.mp3|22 take /a.mp3|22 add /b.mp3|new 2 /gone.mp3 /d.mp3|");
    } finally { fs.rmSync(d, { recursive: true }); }
});
