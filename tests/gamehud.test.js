const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/gamehud.js");
const { DEFAULTS } = require("../lib/defaults.js");

test("parseLine reads one layer line (comm last, may hold spaces)", () => {
    assert.deepEqual(H.parseLine("v1 10 1 3 16667,16667 Elden Ring.exe"),
        { pid: 10, ppid: 1, sc: 3, ft: [16667, 16667], exe: "Elden Ring.exe" });
    assert.deepEqual(H.parseLine("v1 10 1 3 16667\n").exe, "");
});

test("parseLine refuses a wrong version, bad numbers, empty or oversized lines", () => {
    for (const l of ["v2 10 1 3 16667 a", "v1 x 1 3 5 a", "v1 10 1 3  a", "v1 10 1 3 5,abc a", "v1 10 1 3 -5 a", "",
                     "v1 10 1 3 " + Array(5000).fill(1000).join(",") + " a", "v1 1 1 1 1 " + "x".repeat(70000)])
        assert.equal(H.parseLine(l), null, l.slice(0, 40));
});

function steady(us, seconds) {
    let src = {};
    const per = Math.round(100000 / us);              // frames per 100 ms batch
    for (let t = 0; t < seconds * 1000; t += 100) src = H.feed(src, { pid: 5, ppid: 1, sc: 1, exe: "g", ft: Array(per).fill(us) }, t);
    return src;
}

test("stats: a steady 60 fps game reads 60 everywhere", () => {
    const src = steady(16667, 10);
    const s = H.stats(src["5:1"].frames, 9900);
    for (const k of ["fps", "avg", "low1", "low01"]) assert.ok(Math.abs(s[k] - 60) < 0.5, k + " " + s[k]);
    assert.ok(s.ft.length > 0 && s.ft.length <= 120);
});

test("stats: 1 % / 0.1 % low are MangoHud's percentiles (fps_metrics.h: sort slowest first, idx = p*n - 1)", () => {
    const frames = Array(990).fill(10000).concat(Array(10).fill(100000)).map(ft => ({ t: 0, ft }));
    const s = H.stats(frames, 0);
    assert.ok(Math.abs(s.avg - 1e6 / 10900) < 0.01, "avg " + s.avg);
    assert.equal(s.low1, 10);                          // idx 9: still one of the 10 slow frames
    assert.equal(s.low01, 10);                         // idx 0
    const more = Array(980).fill(10000).concat(Array(20).fill(50000)).map(ft => ({ t: 0, ft }));
    assert.equal(H.stats(more, 0).low1, 20);
    assert.ok(H.stats(more, 0).low01 <= H.stats(more, 0).low1);
});

test("stats keeps MangoHud's window: the last 10000 frames", () => {
    let src = H.feed({}, { pid: 1, ppid: 0, sc: 1, exe: "", ft: Array(4000).fill(100000) }, 0);
    src = H.feed(src, { pid: 1, ppid: 0, sc: 1, exe: "", ft: Array(10000).fill(10000) }, 100);
    assert.equal(src["1:1"].frames.length, 10000);
    assert.equal(H.stats(src["1:1"].frames, 100).low01, 100);
    assert.equal(H.stats([], 0), null);
});

test("expire drops a source silent for more than 2 s", () => {
    let src = H.feed({}, { pid: 1, ppid: 0, sc: 1, exe: "a", ft: [16667] }, 0);
    src = H.feed(src, { pid: 2, ppid: 0, sc: 1, exe: "b", ft: [16667] }, 2);
    src = H.expire(src, 2001);
    assert.deepEqual(Object.keys(src), ["2:1"]);
});

test("pickSource follows the focused window: its pid, then its child, then the busiest", () => {
    let src = H.feed({}, { pid: 7, ppid: 1, sc: 1, exe: "browser", ft: Array(300).fill(3000) }, 1000);
    src = H.feed(src, { pid: 9, ppid: 4, sc: 2, exe: "game", ft: Array(60).fill(16667) }, 1000);
    assert.equal(H.pickSource(src, 9, 1000), "9:2");
    assert.equal(H.pickSource(src, 4, 1000), "9:2");
    assert.equal(H.pickSource(src, 123, 1000), "7:1");
    assert.equal(H.pickSource({}, 9, 1000), "");
});

test("level colours FPS against [low, high]", () => {
    assert.equal(H.level(29, [30, 60]), "low");
    assert.equal(H.level(45, [30, 60]), "mid");
    assert.equal(H.level(60, [30, 60]), "high");
});

test("settings normalises the gameHud config", () => {
    assert.deepEqual(H.settings(undefined), H.DEFAULTS);
    const s = H.settings({ blocks: ["cpu", "bogus", "cpu"], scale: 9, style: "x", thresholds: [70, 20], periodMs: 10, exclude: [" Foo ", "", 3] });
    assert.deepEqual(s.blocks, ["cpu"]);
    assert.equal(s.scale, 2);
    assert.equal(s.style, "panel");
    assert.deepEqual(s.thresholds, [20, 70]);
    assert.equal(s.periodMs, 250);
    assert.deepEqual(s.exclude, ["foo"]);
});

test("lib/defaults.js gameHud is lib/gamehud.js DEFAULTS", () => {
    assert.deepEqual(DEFAULTS.gameHud, H.DEFAULTS);
});

test("shown: off in Settings hides all; a toggle by hand wins; else auto with Game Mode or a game's frames", () => {
    const base = { enabled: true, auto: true, forced: null, gameMode: false, hasSource: false };
    assert.equal(H.shown(base), false);
    assert.equal(H.shown(Object.assign({}, base, { hasSource: true })), true);
    assert.equal(H.shown(Object.assign({}, base, { gameMode: true })), true);
    assert.equal(H.shown(Object.assign({}, base, { auto: false, hasSource: true })), false);
    assert.equal(H.shown(Object.assign({}, base, { forced: true })), true);
    assert.equal(H.shown(Object.assign({}, base, { forced: false, hasSource: true })), false);
    assert.equal(H.shown(Object.assign({}, base, { enabled: false, forced: true })), false);
});

test("forcedAfter: a toggle flips what shows; a hand choice ends with the game", () => {
    assert.equal(H.forcedAfter("toggle", null, false, {}), true);
    assert.equal(H.forcedAfter("toggle", null, true, {}), false);
    assert.equal(H.forcedAfter("on", false, false, {}), true);
    assert.equal(H.forcedAfter("off", true, true, {}), false);
    assert.equal(H.forcedAfter("tick", false, false, { gameMode: false, hasSource: false }), null);
    assert.equal(H.forcedAfter("tick", false, false, { gameMode: false, hasSource: true }), false);
    assert.equal(H.forcedAfter("tick", true, true, { gameMode: false, hasSource: false }), true);   // shown by hand with no game: stays
});
