const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/wallpaper.js");

test("kind by extension, case-insensitive", () => {
  assert.equal(W.kind("/a/b.JPG"), "image");
  assert.equal(W.kind("/a/b.webp"), "image");
  assert.equal(W.kind("/a/b.Mp4"), "video");
  assert.equal(W.kind("/a/b.mkv"), "video");
  assert.equal(W.kind("/a/b.txt"), null);
  assert.equal(W.kind("/a/noext"), null);
});

test("filterItems by kind, favorites, recent order", () => {
  const files = ["/w/a.jpg", "/w/b.mp4", "/w/c.png"];
  assert.deepEqual(W.filterItems(files, { filter: "images" }), ["/w/a.jpg", "/w/c.png"]);
  assert.deepEqual(W.filterItems(files, { filter: "videos" }), ["/w/b.mp4"]);
  assert.deepEqual(W.filterItems(files, { filter: "favorites", favorites: ["/w/c.png"] }), ["/w/c.png"]);
  assert.deepEqual(W.filterItems(files, { filter: "recent", history: ["/w/c.png", "/gone.jpg", "/w/a.jpg"] }), ["/w/c.png", "/w/a.jpg"]);
  assert.deepEqual(W.filterItems(files, {}), files);
});

test("filterItems query ignores case and Vietnamese diacritics, matches file name only", () => {
  const files = ["/home/Đà Lạt/x.jpg", "/w/Hà Nội phố.jpg", "/w/sea.png"];
  assert.deepEqual(W.filterItems(files, { query: "ha noi" }), ["/w/Hà Nội phố.jpg"]);
  assert.deepEqual(W.filterItems(files, { query: "SEA" }), ["/w/sea.png"]);
  assert.deepEqual(W.filterItems(files, { query: "da lat" }), []);
});

test("nextRotation does not repeat until the pool is exhausted", () => {
  const files = ["a", "b", "c"];
  let shown = [];
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    const r = W.nextRotation(files, shown, () => 0);
    assert.ok(!seen.has(r.pick));
    seen.add(r.pick);
    shown = r.shown;
  }
  const r = W.nextRotation(files, shown, () => 0);
  assert.notEqual(r.pick, shown[shown.length - 1]); // no immediate repeat on reset
  assert.deepEqual(r.shown, [r.pick]);
});

test("nextRotation with empty or single list", () => {
  assert.equal(W.nextRotation([], [], Math.random).pick, null);
  assert.equal(W.nextRotation(["only"], ["only"], Math.random).pick, "only");
});

test("pushHistory moves to front, dedupes, caps", () => {
  assert.deepEqual(W.pushHistory(["b", "a", "c"], "a", 3), ["a", "b", "c"]);
  assert.deepEqual(W.pushHistory(["a", "b", "c"], "d", 3), ["d", "a", "b"]);
});

test("baseName strips dir and extension", () => {
  assert.equal(W.baseName("/w/Hà Nội.jpg"), "Hà Nội");
});

test("fileUrl percent-encodes each path segment", () => {
  assert.equal(W.fileUrl("/w/wall #3.jpg"), "file:///w/wall%20%233.jpg");
  assert.equal(W.fileUrl("/w/a%20b?.png"), "file:///w/a%2520b%3F.png");
  assert.equal(W.fileUrl("/w/Hà Nội.jpg"), "file:///w/H%C3%A0%20N%E1%BB%99i.jpg");
  assert.equal(W.fileUrl(""), "");
});

test("filterItems can use precomputed folded names", () => {
  const files = ["/w/Hà Nội.jpg", "/w/sea.png"];
  const folded = { "/w/Hà Nội.jpg": "ha noi", "/w/sea.png": "sea" };
  assert.deepEqual(W.filterItems(files, { query: "noi", folded }), ["/w/Hà Nội.jpg"]);
});

test("colorBucket: dominant saturated hue wins, dull images are gray", () => {
  assert.equal(W.colorBucket(["#ff0000", "#ee1111", "#202020"]), "red");
  assert.equal(W.colorBucket(["#ff8800", "#ff9900"]), "orange");
  assert.equal(W.colorBucket(["#ffee00"]), "yellow");
  assert.equal(W.colorBucket(["#22cc44", "#11aa33"]), "green");
  assert.equal(W.colorBucket(["#2266ff", "#0044cc", "#ffffff"]), "blue");
  assert.equal(W.colorBucket(["#8833ff", "#7722dd"]), "purple");
  assert.equal(W.colorBucket(["#ff44aa", "#ee3399"]), "pink");
  assert.equal(W.colorBucket(["#808080", "#101010", "#f0f0f0", "#7a7f80"]), "gray");
  assert.equal(W.colorBucket([]), "gray");
  assert.equal(W.colorBucket(["junk"]), "gray");
});

test("filterItems by colour bucket", () => {
  const files = ["/w/a.jpg", "/w/b.jpg", "/w/c.mp4"];
  const colors = { "/w/a.jpg": "red", "/w/c.mp4": "red", "/w/b.jpg": "blue" };
  assert.deepEqual(W.filterItems(files, { filter: "all", color: "red", colors }), ["/w/a.jpg", "/w/c.mp4"]);
  assert.deepEqual(W.filterItems(files, { filter: "videos", color: "red", colors }), ["/w/c.mp4"]);
  assert.deepEqual(W.filterItems(files, { filter: "all", color: "", colors }), files);
});

test("parseColorLines: tab-separated path and hex samples", () => {
  const out = W.parseColorLines("/w/a b.jpg\t#FF0000 #EE1111 \n/w/x.jpg\t\nbroken\n");
  assert.deepEqual(out, { "/w/a b.jpg": "red", "/w/x.jpg": "gray" });
});

test("per-screen wallpapers: apply to all clears overrides, to some pins the others", () => {
  const screens = ["DP-1", "DP-3"];
  let st = { current: "/a.jpg", perScreen: {} };
  st = W.applyTo(st, "/b.jpg", ["DP-3"], screens);
  assert.equal(W.currentFor(st, "DP-1"), "/a.jpg");
  assert.equal(W.currentFor(st, "DP-3"), "/b.jpg");
  assert.equal(st.current, "/b.jpg");            // colours follow the last applied wallpaper
  st = W.applyTo(st, "/c.jpg", [], screens);     // all screens
  assert.deepEqual(st.perScreen, {});
  assert.equal(W.currentFor(st, "DP-1"), "/c.jpg");
  assert.equal(W.currentFor({ current: "/x", perScreen: { "HDMI-1": "/y" } }, "DP-9"), "/x");
});

test("live wallpaper pauses by the chosen rule: never | fullscreen | windows (any window on that screen)", () => {
  const W2 = require("../lib/wallpaper.js");
  const s = (windows, fullscreen, extra) => Object.assign({ windows, fullscreen, locked: false, performance: false }, extra || {});
  assert.equal(W2.videoPaused("never", s(3, true)), false);
  assert.equal(W2.videoPaused("fullscreen", s(3, false)), false);
  assert.equal(W2.videoPaused("fullscreen", s(1, true)), true);
  assert.equal(W2.videoPaused("windows", s(0, false)), false);
  assert.equal(W2.videoPaused("windows", s(1, false)), true);
  assert.equal(W2.videoPaused("weird", s(1, false)), true);              // unknown → the default (windows)
  assert.equal(W2.videoPaused("never", s(0, false, { locked: true })), true);       // under the lock screen
  assert.equal(W2.videoPaused("never", s(0, false, { performance: true })), true);  // performance mode
});

test("mpvpaper options: frames at the video's own rate (no display-resample), cheap scaling, an IPC socket", () => {
  const W2 = require("../lib/wallpaper.js");
  const o = W2.mpvOptions("/run/user/1000/sell-mpv-DP-1.sock");
  assert.doesNotMatch(o, /display-resample/);
  assert.match(o, /\bno-audio\b/);
  assert.match(o, /\bloop\b/);
  assert.match(o, /\bhwdec=auto-safe\b/);
  assert.match(o, /\bprofile=fast\b/);
  assert.match(o, /input-ipc-server=\/run\/user\/1000\/sell-mpv-DP-1\.sock/);
});

test("mpvpaper options: no auto-loaded mpv scripts (mpv-mpris would list the wallpaper as a media player)", () => {
  const W2 = require("../lib/wallpaper.js");
  for (const o of [W2.mpvOptions("/s", 30, "cover"), W2.mpvOptions("", 0)])
    assert.match(o, /(^| )load-scripts=no( |$)/);
});

// The Qt player draws a video only once we know mpvpaper is missing: before the check returns, every
// screen started a player on the original file next to mpvpaper's.
test("qtVideo: not before the mpvpaper check, Qt when it is missing or chosen", () => {
    const W = require("../lib/wallpaper.js");
    const o = { kind: "video", allowed: true, backend: "mpvpaper", probed: true, hasMpvpaper: true };
    assert.equal(W.qtVideo(o), false);
    assert.equal(W.qtVideo({ ...o, hasMpvpaper: false }), true);
    assert.equal(W.qtVideo({ ...o, hasMpvpaper: false, probed: false }), false);
    assert.equal(W.qtVideo({ ...o, backend: "qt" }), true);
    assert.equal(W.qtVideo({ ...o, backend: "qt", probed: false }), true);
    assert.equal(W.qtVideo({ ...o, backend: "qt", allowed: false }), false);
    assert.equal(W.qtVideo({ ...o, backend: "qt", kind: "image" }), false);
});

test("WallpaperLayer asks qtVideo (with the probe state)", () => {
    const fs = require("node:fs");
    const s = fs.readFileSync(__dirname + "/../modules/background/WallpaperLayer.qml", "utf8");
    assert.match(s, /W\.qtVideo\(\{[^}]*probed: Wallpaper\.mpvProbed/);
});

test("4.12.1: mpvOptions caps the frame rate when asked (30 fps halves mpvpaper + niri redraws)", () => {
    const W = require("../lib/wallpaper.js");
    assert.match(W.mpvOptions("/s", 30), /(^| )vf=fps=30( |$)/);
    assert.doesNotMatch(W.mpvOptions("/s"), /vf=/);
    assert.doesNotMatch(W.mpvOptions("/s", 0), /vf=/);
    assert.doesNotMatch(W.mpvOptions("/s", "abc"), /vf=/);
    assert.match(W.mpvOptions("/s", 24.5), /vf=fps=24( |$)/);    // whole numbers only, no spaces in the option string
});

test("4.12.2: no input for N minutes pauses the video whatever the pause mode", () => {
    const W = require("../lib/wallpaper.js");
    for (const m of ["never", "fullscreen", "windows"]) assert.equal(W.videoPaused(m, { windows: 0, idle: true }), true);
    assert.equal(W.videoPaused("never", { windows: 0, idle: false }), false);
    assert.deepEqual(W.IDLE_PAUSE_MINUTES, [0, 5, 15, 30]);
});

test("4.7.1: the video stops as soon as the screens start dimming (before niri powers them off)", () => {
    const W = require("../lib/wallpaper.js");
    assert.equal(W.videoPaused("never", { windows: 0, dimming: true }), true);
    assert.equal(W.videoPaused("never", { windows: 0, dimming: false }), false);
});

// 4.7.10.2 (R3#7): a screen's own wallpaper follows its monitor (key from Config.screenKey), the
// old port entry still read
test("currentFor/applyTo: per-screen wallpaper under the monitor's key", () => {
  const keys = { "DP-1": "LG A 1", "DP-3": "LG B 2" };
  const old = { current: "/a.jpg", perScreen: { "DP-3": "/old.jpg" } };
  assert.equal(W.currentFor(old, "DP-3", keys["DP-3"]), "/old.jpg");
  const st = W.applyTo(old, "/b.jpg", ["DP-1"], ["DP-1", "DP-3"], keys);
  assert.deepEqual(st.perScreen, { "LG A 1": "/b.jpg", "LG B 2": "/old.jpg" });
  // the monitor moved to DP-2: still its wallpaper
  assert.equal(W.currentFor(st, "DP-2", "LG A 1"), "/b.jpg");
  assert.equal(W.currentFor(st, "DP-1"), "/b.jpg");   // (no key: current)
});

test("wall colours: after a batch — go on when it worked; a failed one is retried once if a request came while it ran", () => {
    assert.equal(W.colorsNext(0, false), true);
    assert.equal(W.colorsNext(0, true), true);
    assert.equal(W.colorsNext(1, false), false);
    assert.equal(W.colorsNext(1, true), true);
});

// 5.31.1: how a wallpaper fits a screen of another aspect
test("wallpaper: fitFor (screen override, else global, default cover) and mpv options by fit", () => {
    assert.deepEqual(W.FITS, ["cover", "contain", "blur"]);
    assert.equal(W.fitFor("DP-1", undefined, {}), "cover");
    assert.equal(W.fitFor("DP-1", "blur", {}), "blur");
    assert.equal(W.fitFor("DP-1", "blur", { "DP-1": "contain" }), "contain");
    assert.equal(W.fitFor("DP-3", "nonsense", { "DP-1": "contain" }), "cover");
    assert.match(W.mpvOptions("", 0, "cover"), /panscan=1\.0/);
    assert.match(W.mpvOptions("", 0), /panscan=1\.0/);
    // not cover: never cropped by mpv (the copy already has the screen's size; a linked original letterboxes)
    assert.match(W.mpvOptions("", 0, "contain"), /panscan=0\.0/);
    assert.match(W.mpvOptions("", 0, "blur"), /panscan=0\.0/);
});

// 5.40: a 60 fps video wallpaper on 2 screens kept the GPU at 34 W (17 W idle); capped at 30 fps
// 21 W (máy đo: RTX 3060, 2560x1080 + 1920x1080) — the cap is the default
test("wallpaper: video wallpapers are capped at 30 fps by default", () => {
    const D = require("../lib/defaults.js");
    const d = D.DEFAULTS || D.defaults || D;
    assert.equal(d.wallpaper.video.fps, 30);
});

// audit 4 R3#H1: a wallpaper saved for a monitor (its id) still shows on it when an identical twin
// is plugged in (both screens are then keyed by port)
test("currentFor: the monitor's own wallpaper still applies when its key falls back to the port (twin)", () => {
    const st = { current: "/w/all.jpg", perScreen: { "Maker View27 0x01010101": "/w/mine.jpg" } };
    assert.equal(W.currentFor(st, "DP-3", "DP-3", "Maker View27 0x01010101"), "/w/mine.jpg");
    assert.equal(W.currentFor({ current: "/w/all.jpg", perScreen: { "DP-3": "/w/port.jpg", "Maker View27 0x01010101": "/w/mine.jpg" } }, "DP-3", "DP-3", "Maker View27 0x01010101"), "/w/port.jpg");
    assert.equal(W.currentFor(st, "HDMI-A-1", "HDMI-A-1", ""), "/w/all.jpg");
});

// audit 6 R3#H2: perScreen was rebuilt from the connected screens only — a laptop off its dock that
// picks a wallpaper lost every external monitor's own one (and with 2 of 3 connected, the third's)
test("applyTo keeps the entries of monitors not connected", () => {
  const st = { current: "/a.jpg", perScreen: { "LG A 1": "/a1.jpg", "DELL B 2": "/b2.jpg", "BOE C 3": "/c3.jpg" } };
  // only the laptop panel connected, picked for it (= every connected screen)
  let r = W.applyTo(st, "/new.jpg", ["eDP-1"], ["eDP-1"], { "eDP-1": "BOE C 3" });
  assert.equal(r.current, "/new.jpg");
  assert.equal(r.perScreen["LG A 1"], "/a1.jpg");
  assert.equal(r.perScreen["DELL B 2"], "/b2.jpg");
  assert.equal(W.currentFor(r, "eDP-1", "BOE C 3"), "/new.jpg");
  // two of three connected, picked for one
  r = W.applyTo(st, "/n2.jpg", ["DP-1"], ["DP-1", "eDP-1"], { "DP-1": "LG A 1", "eDP-1": "BOE C 3" });
  assert.deepEqual(r.perScreen, { "LG A 1": "/n2.jpg", "BOE C 3": "/c3.jpg", "DELL B 2": "/b2.jpg" });
  // "every screen" (no screen named) still clears them all
  assert.deepEqual(W.applyTo(st, "/all.jpg", [], ["eDP-1"], { "eDP-1": "BOE C 3" }).perScreen, {});
});
test("applyTo / currentFor: a port entry set while a twin was plugged in wins once alone (audit 6 R3#H1/H2)", () => {
  // twins on DP-3 / HDMI-A-1 (key = port); the monitor's id entry is older
  const ids = { "DP-3": "M V 1", "HDMI-A-1": "M V 1" };
  const r = W.applyTo({ current: "/a.jpg", perScreen: { "M V 1": "/old.jpg" } }, "/new.jpg", ["DP-3"], ["DP-3", "HDMI-A-1"], { "DP-3": "DP-3", "HDMI-A-1": "HDMI-A-1" }, ids);
  assert.equal(r.perScreen["M V 1"], undefined, "the connected monitor's old id entry goes");
  assert.equal(r.perScreen["HDMI-A-1"], "/old.jpg", "the twin not picked keeps what it showed (its monitor's id entry)");
  // alone again on DP-3: its key is the id; the newer port entry is shown
  assert.equal(W.currentFor(r, "DP-3", "M V 1", "M V 1"), "/new.jpg");
});

// 6.72: resolution filter — sizes read in the background (scripts/wall-colors.sh --size)
test("parseSizeLines: path TAB WxH; unreadable → 0×0", () => {
  assert.deepEqual(W.parseSizeLines("/w/a b.jpg\t3840x2160\n/w/v.mp4\t1920x1080\n/w/x.png\t\n/w/y.png\tjunk\nbroken\n"),
    { "/w/a b.jpg": [3840, 2160], "/w/v.mp4": [1920, 1080], "/w/x.png": [0, 0], "/w/y.png": [0, 0] });
});

test("meetsRes: the long side and the short side both reach the minimum (portrait counts turned)", () => {
  assert.equal(W.meetsRes([3840, 2160], [2560, 1440]), true);
  assert.equal(W.meetsRes([1920, 1080], [2560, 1440]), false);
  assert.equal(W.meetsRes([2160, 3840], [3840, 2160]), true);
  assert.equal(W.meetsRes([2560, 1080], [2560, 1440]), false);
  assert.equal(W.meetsRes(undefined, [1920, 1080]), false);
  assert.equal(W.meetsRes([0, 0], null), true);
});

test("filterItems: res keeps files at least that size; unknown size left out only while filtering", () => {
  const paths = ["/w/a.jpg", "/w/b.jpg", "/w/c.jpg"];
  const sizes = { "/w/a.jpg": [3840, 2160], "/w/b.jpg": [1920, 1080] };
  assert.deepEqual(W.filterItems(paths, { res: [2560, 1440], sizes }), ["/w/a.jpg"]);
  assert.deepEqual(W.filterItems(paths, { res: [1920, 1080], sizes }), ["/w/a.jpg", "/w/b.jpg"]);
  assert.deepEqual(W.filterItems(paths, { res: null, sizes }), paths);
});

test("picker: the resolution chip feeds filterItems from WallColors.sizes (6.72.1)", () => {
  const fs = require("node:fs");
  const pick = fs.readFileSync(__dirname + "/../modules/wallpaper/WallpaperPicker.qml", "utf8");
  const svc = fs.readFileSync(__dirname + "/../services/WallColors.qml", "utf8");
  assert.match(pick, /res: resMin, sizes: WallColors\.sizes/);
  assert.match(pick, /resId = "";/);                         // reset when the picker opens
  assert.match(svc, /wall-colors\.sh", "--size"\]/);
  assert.match(svc, /W\.parseSizeLines\(/);
});
