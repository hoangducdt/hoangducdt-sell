const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/privacy.js");
const N = require("../lib/niri.js");

const link = (active, srcCls, dstCls, props) => ({ active, source: { cls: srcCls, props: {} }, target: { cls: dstCls, props: props || {} } });

test("a recording app on a microphone counts; a capture of the speakers (visualiser) does not", () => {
    const r = P.usage([
        link(true, "Audio/Source", "Stream/Input/Audio", { "application.name": "Firefox" }),
        link(true, "Audio/Sink", "Stream/Input/Audio", { "application.process.binary": "cava" }),
        link(true, "Audio/Source/Virtual", "Stream/Input/Audio", { "application.process.binary": "pw-record" })
    ], []);
    assert.deepEqual(r.mic, ["Firefox", "Pw-record"]);
    assert.deepEqual(r.camera, []);
    assert.equal(r.screen.length, 0);
});

test("idle links (paused / corked) are ignored; the same app is listed once", () => {
    const r = P.usage([
        link(false, "Audio/Source", "Stream/Input/Audio", { "application.name": "Discord" }),
        link(true, "Audio/Source", "Stream/Input/Audio", { "application.name": "OBS" }),
        link(true, "Audio/Source", "Stream/Input/Audio", { "application.name": "OBS" })
    ], []);
    assert.deepEqual(r.mic, ["OBS"]);
});

test("camera: a video device feeding an app; niri's screencast stream is not a camera", () => {
    const r = P.usage([
        link(true, "Video/Source", "Stream/Input/Video", { "application.name": "Zoom" }),
        link(true, "Stream/Output/Video", "Stream/Input/Video", { "application.process.binary": "gpu-screen-recorder" })
    ], []);
    assert.deepEqual(r.camera, ["Zoom"]);
});

test("screen share: niri's active casts (output or window); inactive ones don't count", () => {
    const r = P.usage([], [
        { stream_id: 1, is_active: true, target: { Output: { name: "DP-1" } }, pw_node_id: 95 },
        { stream_id: 2, is_active: false, target: { Window: { id: 7 } } },
        { stream_id: 3, is_active: true, target: { Window: { id: 9 } } }
    ]);
    assert.deepEqual(r.screen, [{ id: 1, output: "DP-1", window: null }, { id: 3, output: "", window: 9 }]);
});

test("summary: the most sensitive kind first (screen > camera > mic), apps joined", () => {
    assert.equal(P.summary({ mic: [], camera: [], screen: [] }), null);
    assert.deepEqual(P.summary({ mic: ["Firefox"], camera: [], screen: [] }), { kind: "mic", icon: "mic", apps: ["Firefox"] });
    assert.deepEqual(P.summary({ mic: ["Discord"], camera: ["Zoom"], screen: [] }), { kind: "camera", icon: "videocam", apps: ["Zoom", "Discord"] });
    assert.equal(P.summary({ mic: [], camera: [], screen: [{ id: 1 }] }).kind, "screen");
});

test("niri reducer keeps the casts: full list, started/changed, stopped", () => {
    let s = N.create();
    assert.deepEqual(s.casts, []);
    s = N.apply(s, { CastsChanged: { casts: [{ stream_id: 1, is_active: true }] } });
    assert.equal(s.casts.length, 1);
    s = N.apply(s, { CastStartedOrChanged: { cast: { stream_id: 1, is_active: false } } });
    assert.equal(s.casts[0].is_active, false);
    s = N.apply(s, { CastStartedOrChanged: { cast: { stream_id: 2, is_active: true } } });
    assert.equal(s.casts.length, 2);
    s = N.apply(s, { CastStopped: { stream_id: 1 } });
    assert.deepEqual(s.casts.map(c => c.stream_id), [2]);
});

test("a recording stream without an app name still shows the chip (as an unknown app) (audit 3 R1#12)", () => {
    const u = P.usage([{ active: true, source: { cls: "Audio/Source" }, target: { cls: "Stream/Input/Audio", props: {} } }], []);
    assert.deepEqual(u.mic, [P.UNKNOWN]);
    assert.notEqual(P.summary(u), null);
    assert.match(require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/bar/PrivacyIndicator.qml"), "utf8"), /a === "\?" \? I18n\.tr\("ứng dụng không rõ"\)/);
});

const dynCast = (target, extra) => Object.assign({ stream_id: 3, session_id: 9, kind: "PipeWire", is_active: true, is_dynamic_target: true, target }, extra || {});
const wins = [{ id: 1, title: "Meet", app_id: "firefox" }, { id: 2, title: "", app_id: "kitty" }];

test("castMenu: no dynamic cast → only the stop row of a PipeWire cast", () => {
    const m = P.castMenu([dynCast({ Output: { name: "DP-1" } }, { is_dynamic_target: false })], wins, ["DP-1"], 1);
    assert.equal(m.dynamic, false);
    assert.equal(m.target, null);
    assert.deepEqual(m.items.map(i => i.kind), ["stop"]);
    assert.deepEqual(m.items[0].argv, ["stop-cast", "--session-id", "9"]);
});

test("castMenu: dynamic cast lists focused window first, other windows, outputs, clear, stop — current marked", () => {
    const m = P.castMenu([dynCast({ Window: { id: 2 } })], wins, ["DP-1", "HDMI-A-1"], 1);
    assert.equal(m.dynamic, true);
    assert.deepEqual(m.target, { kind: "window", id: 2 });
    assert.deepEqual(m.items.map(i => i.kind), ["focused", "window", "output", "output", "clear", "stop"]);
    assert.deepEqual(m.items[0].argv, ["set-dynamic-cast-window", "--id", "1"]);
    assert.equal(m.items[1].label, "kitty");
    assert.equal(m.items[1].current, true);
    assert.deepEqual(m.items[2].argv, ["set-dynamic-cast-monitor", "DP-1"]);
    assert.deepEqual(m.items[4].argv, ["clear-dynamic-cast-target"]);
    assert.equal(m.items.filter(i => i.current).length, 1);
});

test("castMenu: output and cleared targets; no focused window → no 'focused' row", () => {
    const o = P.castMenu([dynCast({ Output: { name: "HDMI-A-1" } })], [], ["DP-1", "HDMI-A-1"], null);
    assert.deepEqual(o.target, { kind: "output", name: "HDMI-A-1" });
    assert.equal(o.items.find(i => i.current).argv[1], "HDMI-A-1");
    assert.equal(o.items.some(i => i.kind === "focused"), false);
    const n = P.castMenu([dynCast({ Nothing: {} })], [], ["DP-1"], null);
    assert.deepEqual(n.target, { kind: "nothing" });
    assert.equal(n.items.find(i => i.current).kind, "clear");
});

test("castMenu: wlr-screencopy casts get no stop row; two streams of one session → one stop row", () => {
    const m = P.castMenu([
        { stream_id: 1, session_id: 4, kind: "WlrScreencopy", is_active: true, is_dynamic_target: false, target: { Output: { name: "DP-1" } } },
        { stream_id: 5, session_id: 6, kind: "PipeWire", is_active: true, is_dynamic_target: false, target: { Output: { name: "DP-1" } } },
        { stream_id: 7, session_id: 6, kind: "PipeWire", is_active: true, is_dynamic_target: false, target: { Window: { id: 1 } } }
    ], wins, ["DP-1"], 1);
    assert.deepEqual(m.items.map(i => i.argv.join(" ")), ["stop-cast --session-id 6"]);
});

test("castMenu: says how many casts there are; the menu is built only while open and closes with none (audit 7)", () => {
    assert.equal(P.castMenu([], wins, ["DP-1"], 1).count, 0);
    assert.equal(P.castMenu([dynCast({ Output: { name: "DP-1" } })], wins, ["DP-1"], 1).count, 1);
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "modules/bar/CastMenu.qml"), "utf8");
    assert.match(src, /readonly property string menuKey: open \? JSON\.stringify\(P\.castMenu\(/);
    assert.match(src, /readonly property var menu: JSON\.parse\(menuKey\)/);
    assert.match(src, /onMenuChanged: if \(open && menu\.count === 0\) close\(\)/);
});

test("niri/sell.kdl: the screen-share menu is blocked out of screencasts (audit 7)", () => {
    const k = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "niri/sell.kdl"), "utf8");
    assert.match(k, /layer-rule \{\s*match namespace="\^sell-castmenu\$"\s*match namespace="\^sell-launcher\$"\s*block-out-from "screencast"\s*\}/);
});

test("6.112.1: location is the least sensitive kind; its apps join the others", () => {
    assert.deepEqual(P.summary({ mic: [], camera: [], screen: [], location: ["firefox"] }), { kind: "location", icon: "location_on", apps: ["firefox"] });
    assert.deepEqual(P.summary({ mic: ["Discord"], camera: [], screen: [], location: ["firefox"] }), { kind: "mic", icon: "mic", apps: ["Discord", "firefox"] });
    assert.equal(P.summary({ mic: [], camera: [], screen: [], location: [] }), null);
});

test("edge: incomplete links and targetless casts", () => {
    const links = [null, { active: true }, { active: true, source: {} }, { active: true, source: {}, target: {} }];
    assert.deepEqual(P.usage(links, [null, { is_active: true, stream_id: 0 }]),
        { mic: [], camera: [], screen: [{ id: 0, output: "", window: null }], viewers: [], micSources: [] });
    assert.equal(P.summary({}), null);
});

test("edge: dynamic cast without a target or available windows", () => {
    const menu = P.castMenu([null, {}, { stream_id: 0, is_dynamic_target: true }]);
    assert.equal(menu.count, 1);
    assert.deepEqual(menu.target, { kind: "nothing" });
    assert.deepEqual(menu.items.map(i => [i.kind, i.current]), [["clear", true]]);
});

test("the microphone chip shows for parec and for a program that borrows the level meter's name", () => {
    const AS = require("../lib/audiostreams.js");
    const mic = p => P.usage([{ active: true, source: { cls: "Audio/Source" }, target: { cls: "Stream/Input/Audio", props: p } }], [], AS.streamInfo).mic.length;
    assert.equal(mic({ "application.name": "parec", "application.process.binary": "parec", "media.name": "record" }), 1);
    assert.equal(mic({ "application.name": "Spy", "application.process.binary": "spy", "media.name": "Peak detect" }), 1);
    assert.equal(mic({ "application.name": "sell-meter", "application.process.binary": "spy" }), 1);
    for (const bin of ["parec", "pacat", "/usr/bin/pacat"]) assert.equal(mic({ "application.name": "sell-meter", "application.process.binary": bin, "media.name": "Peak detect" }), 0, bin);
    assert.equal(mic({ "application.name": "pacat", "application.process.binary": "pacat", "media.name": "Peak detect" }), 1);
    assert.equal(mic({ "application.name": "sell-meter", "application.process.binary": "pacat", "media.name": "record" }), 1);
    assert.equal(mic({ "application.name": "PulseAudio Volume Control", "application.process.binary": "pavucontrol", "media.name": "Peak detect" }), 0);
});
