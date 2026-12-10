const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/privacy.js");
const N = require("../lib/niri.js");

// one PipeWire link group, as the QML side hands it over: plain media classes + the stream's props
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
