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

test("texts: what each cell shows; a value nobody could read is an empty string (cell hidden)", () => {
    const stat = { fps: 59.6, avg: 60.04, low1: 50.9, low01: 48.2, ft: [16667, 16000, 17200] };
    const hw = { gpuUse: 72.99, gpuTemp: 61.97, gpuPower: 145.46, vramUsed: 8038, vramTotal: 12288, cpuUse: 67.04, cpuTemp: 88.5,
                 cpuPower: 144.57, ramUsed: 23327.7, ramTotal: 31990.2, gpuName: "NVIDIA GeForce RTX 3060" };
    const t = H.texts(stat, hw);
    assert.deepEqual([t.fps, t.avg, t.low1, t.low01, t.ms], ["60", "60", "51", "48", "16.6"]);
    assert.deepEqual(t.gpu, { name: "RTX 3060", use: "73%", temp: "62°C", power: "145W" });
    assert.deepEqual(t.cpu, { name: "CPU", use: "67%", temp: "89°C", power: "145W" });
    assert.equal(t.ram, "22.8/31.2 GB");
    assert.equal(t.vram, "7.8/12.0 GB");
    const none = H.texts(null, { gpuUse: -1, gpuTemp: -1, gpuPower: -1, vramUsed: -1, vramTotal: -1, cpuUse: -1, cpuTemp: -1, cpuPower: -1, ramUsed: -1, ramTotal: -1, gpuName: "" });
    assert.deepEqual([none.fps, none.ms, none.gpu.use, none.gpu.name, none.cpu.power, none.ram, none.vram], ["", "", "", "GPU", "", "", ""]);
    assert.equal(H.texts(null, Object.assign({}, hw, { vramUsed: 900, vramTotal: 4096 })).vram, "900 MB/4.0 GB");
});

test("shortGpu: the card's model without the vendor words", () => {
    assert.equal(H.shortGpu("NVIDIA GeForce RTX 3060"), "RTX 3060");
    assert.equal(H.shortGpu("AMD Radeon RX 7800 XT"), "RX 7800 XT");
    assert.equal(H.shortGpu("AMD GPU"), "GPU");
    assert.equal(H.shortGpu(""), "GPU");
});

test("followed: the HUD shows for the focused window's own frames, or any game behind an X11 window (Proton: niri sees xwayland-satellite's pid) — not for a game left running behind a browser (review I2)", () => {
    let src = H.feed({}, { pid: 9, ppid: 4, sc: 1, exe: "game", ft: Array(60).fill(16667) }, 1000);
    assert.equal(H.followed(src, "9:1", 9, ""), true);
    assert.equal(H.followed(src, "9:1", 4, ""), true);
    assert.equal(H.followed(src, "9:1", 555, "firefox"), false);
    assert.equal(H.followed(src, "9:1", 1155881, "xwayland-satell"), true);
    assert.equal(H.followed(src, "", 9, ""), false);
});

test("pickSource: a recreated swapchain (resize, Alt+Enter) wins over the dead one of the same game (review M4)", () => {
    let src = H.feed({}, { pid: 9, ppid: 1, sc: 1, exe: "g", ft: Array(60).fill(16667) }, 1000);
    src = H.feed(src, { pid: 9, ppid: 1, sc: 2, exe: "g", ft: [16667] }, 1500);
    assert.equal(H.pickSource(src, 9, 1500), "9:2");
});

test("defaults follow the sample layout: no background over the game, colours by the parts' makers, no graph", () => {
    assert.equal(H.DEFAULTS.opacity, 0);
    assert.equal(H.DEFAULTS.blur, false);
    assert.equal(H.DEFAULTS.gpuColor, "auto");
    assert.equal(H.DEFAULTS.cpuColor, "auto");
    assert.deepEqual(H.DEFAULTS.blocks, ["fps", "gpu", "vram", "cpu", "ram"]);
    assert.equal(H.settings({ opacity: 0 }).opacity, 0);
});

test("shortCpu: the model as the sample shows it", () => {
    assert.equal(H.shortCpu("AMD Ryzen 7 5800X 8-Core Processor"), "Ryzen 7 5800X");
    assert.equal(H.shortCpu("Intel(R) Core(TM) i7-12700K"), "Core i7-12700K");
    assert.equal(H.shortCpu("13th Gen Intel(R) Core(TM) i5-13600KF"), "Core i5-13600KF");
    assert.equal(H.shortCpu(""), "CPU");
});

test("procOf: the process name an app's command starts (what the layer compares), cut to 15 bytes like comm", () => {
    assert.equal(H.procOf(["/usr/bin/firefox", "%u"]), "firefox");
    assert.equal(H.procOf(["env", "GDK_BACKEND=x11", "obs", "--startreplaybuffer"]), "obs");
    assert.equal(H.procOf(["/opt/heroic/heroic-games-launcher-bin"]), "heroic-games-la");
    assert.equal(H.procOf(["steam", "steam://rungameid/1606180"]), "");     // a Steam game: its process is the game's .exe
    assert.equal(H.procOf(["flatpak", "run", "com.discordapp.Discord"]), "");
    assert.equal(H.procOf([]), "");
});

test("settings: exclude names cut to 15 bytes (the layer only sees that much of comm)", () => {
    assert.deepEqual(H.settings({ exclude: ["Heroic-Games-Launcher", "obs"] }).exclude, ["heroic-games-la", "obs"]);
});

test("vendorOf / colorFor: each part in its maker's colour (NVIDIA green, AMD red, Intel blue); theme / own colour when chosen", () => {
    assert.equal(H.vendorOf("NVIDIA GeForce RTX 3060"), "nvidia");
    assert.equal(H.vendorOf("AuthenticAMD"), "amd");
    assert.equal(H.vendorOf("Radeon RX 7800 XT"), "amd");
    assert.equal(H.vendorOf("GenuineIntel"), "intel");
    assert.equal(H.vendorOf("Iris Xe Graphics"), "intel");
    assert.equal(H.vendorOf("Apple M2"), "");
    assert.equal(H.colorFor("auto", "nvidia"), "#76B900");
    assert.equal(H.colorFor("auto", "amd"), "#ED1C24");
    assert.equal(H.colorFor("auto", "intel"), "#0071C5");
    assert.equal(H.colorFor("auto", ""), "");           // unknown maker: the theme's colour
    assert.equal(H.colorFor("", "nvidia"), "");
    assert.equal(H.colorFor("#123456", "amd"), "#123456");
    assert.equal(H.settings({ gpuColor: "auto", cpuColor: "bogus" }).gpuColor, "auto");
    assert.equal(H.settings({ cpuColor: "bogus" }).cpuColor, "");
});

test("listenerNext: the socket listener's exit → what Settings says and when to try again (5.73 M7)", () => {
    // another shell has the socket: say so, look again now and then (it may close)
    assert.deepEqual(H.listenerNext(3, { delay: 1000 }), { state: "busy", retryMs: 10000 });
    // died: the restart plan's back-off; given up → "failed", shown, no more tries
    assert.deepEqual(H.listenerNext(1, { delay: 4000 }), { state: "restarting", retryMs: 4000 });
    assert.deepEqual(H.listenerNext(1, { delay: -1 }), { state: "failed", retryMs: -1 });
});

// audit 6 R3#M2: the HUD's screen was saved by port; the monitor moved to another port (or the port
// gone) → screens[0], not the screen the game is on. Saved by monitor key now, read back as its port;
// not connected → the focused screen
test("outputFor: the saved monitor's port; not connected → the focused screen", () => {
    const H = require("../lib/gamehud.js");
    const names = ["DP-1", "DP-3"];
    assert.equal(H.outputFor("DP-3", names, "DP-1"), "DP-3");
    assert.equal(H.outputFor("", names, "DP-1"), "DP-1");
    assert.equal(H.outputFor("HDMI-A-2", names, "DP-3"), "DP-3", "saved screen not connected: the focused one");
    assert.equal(H.outputFor("", names, ""), "DP-1", "nothing known: the first");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/gamehud/HudWindow.qml"), "utf8");
    assert.match(src, /H\.outputFor\(Config\.portOf\(cfg\.output \|\| ""\)/);
    const page = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/settings/pages/GameHudPage.qml"), "utf8");
    assert.match(page, /page\.put\("output", v \? Config\.screenKey\(v\) : ""\)/);
});

// audit 6 R4#F1: nothing goes into niri's environment (SELL_FPS=1 for every app) until the user
// picks "every game" in Settings — the default measures only games given the launch option.
test("gameHud.layerMode defaults to per-game", () => {
    assert.equal(H.DEFAULTS.layerMode, "per-game");
    assert.equal(H.settings({}).layerMode, "per-game");
    assert.equal(H.settings({ layerMode: "all" }).layerMode, "all");
});

// audit 6 R5#P3: the 500 ms follow-the-game Timer ran with no FPS source at all, and expire() made a
// new object every tick (a change signal to every binding on `sources`).
test("expire keeps the same object when nothing expired; ticking only while there is something to follow", () => {
    const src = { a: { last: 1000 } };
    assert.equal(H.expire(src, 1500), src);
    assert.deepEqual(H.expire(src, 1000 + H.SILENT_MS + 1), {});
    assert.equal(H.ticking({ enabled: false, live: true, visible: true, forced: true }), false);
    assert.equal(H.ticking({ enabled: true, live: false, visible: false, forced: null }), false);
    assert.equal(H.ticking({ enabled: true, live: true, visible: false, forced: null }), true);
    assert.equal(H.ticking({ enabled: true, live: false, visible: true, forced: null }), true);
    assert.equal(H.ticking({ enabled: true, live: false, visible: false, forced: false }), true);   // the hand "off" waits a tick to clear
});
