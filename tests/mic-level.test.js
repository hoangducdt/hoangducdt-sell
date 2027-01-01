const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../lib/audiometer.js");
const P = require("../lib/privacy.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("the microphone an app records from is known, with its mute state, once each", () => {
    const link = (name, app, muted, cls) => ({ active: true, source: { cls: cls || "Audio/Source", name, muted }, target: { cls: "Stream/Input/Audio", props: { "application.name": app } } });
    const info = p => ({ name: p["application.name"] });
    const u = P.usage([link("mic.usb", "Discord", false), link("mic.usb", "OBS", false), link("mic.lap", "Zoom", true), link("loa", "OBS", false, "Audio/Sink")], [], info);
    assert.deepEqual(u.mic, ["Discord", "OBS", "Zoom"]);
    assert.deepEqual(u.micSources, [{ name: "mic.usb", muted: false }, { name: "mic.lap", muted: true }]);
    assert.equal(P.micMuted(u), false, "one open microphone is enough to be heard");
    assert.equal(P.micMuted({ micSources: [{ name: "a", muted: true }] }), true);
    assert.equal(P.micMuted({ micSources: [] }), false);
    assert.equal(P.summary({ mic: ["Discord"], camera: [], screen: [], micSources: [{ name: "a", muted: true }] }).icon, "mic_off");
    assert.equal(P.summary({ mic: ["Discord"], camera: [], screen: [], micSources: [{ name: "a", muted: false }] }).icon, "mic");
});

test("the level is drawn on a loudness scale: silence flat, speech clearly moving, never outside the chip", () => {
    assert.equal(M.loud(0), 0);
    assert.equal(M.loud(0.001), 0, "room noise");
    assert.ok(M.loud(0.05) > 0.4 && M.loud(0.05) < 0.7, String(M.loud(0.05)));
    assert.equal(M.loud(1), 1);
    assert.equal(M.loud(NaN), 0);
    let h = M.EMPTY;
    assert.equal(h.length, 5);
    h = M.pushLevel(h, 0.5);
    assert.deepEqual([h.length, h[4], h[0]], [5, Math.round(M.loud(0.5) * 10) / 10, 0]);
    for (let i = 0; i < 9; i++) h = M.pushLevel(h, 0);
    assert.deepEqual(h, M.EMPTY);
});

test("the meter runs only while an app uses an open microphone and an indicator is on screen", () => {
    const s = src("services/MicLevel.qml");
    assert.match(s, /wanted: root\.users > 0 && [^?]*\? /);
    assert.match(s, /filter\(m => !m\.muted\)/);
    assert.match(src("modules/bar/PrivacyIndicator.qml"), /MicBars/);
    assert.match(s, /!Idle\.screensOff && !ShellState\.locked/);
});

test("a steady voice draws nothing new, a changing one at most ten times a second (audit 15 R5#1)", () => {
    let h = M.EMPTY;
    for (let i = 0; i < 6; i++) h = M.pushLevel(h, 0.1);
    assert.equal(M.pushLevel(h, 0.101), h, "the same array: no binding wakes");
    assert.equal(M.pushLevel(M.EMPTY, 0), M.EMPTY);
    assert.notEqual(M.pushLevel(h, 0.6), h);
    assert.doesNotMatch(src("modules/bar/MicBars.qml"), /Behavior|Animation/);
});

test("one meter for the bar and the Sound page: a quick mute and unmute starts it again, a crash clears the bars and is retried a few times", () => {
    for (const f of ["services/MicLevel.qml", "modules/settings/pages/AudioPage.qml"]) {
        assert.match(src(f), /LevelMeter \{/, f);
        assert.doesNotMatch(src(f), /audio-meter\.py/, f);
    }
    const m = src("components/LevelMeter.qml");
    assert.match(m, /following !== wanted\) \{ following = ""; running = false; \}/);
    assert.match(m, /onExited: \{\s*cleared\(\);/);
    assert.match(m, /Proc\.restartPlan\(\{ fails: failures, since \}, Date\.now\(\), \{[^}]*max: 6 \}\)/, "a long good run counts as a fresh start");
});

test("the tip says the bars show the computer's microphone, not what the app sends", () => {
    assert.match(src("modules/bar/PrivacyIndicator.qml"), /BarInfo \{[\s\S]*Mức tiếng vào micro của máy/);
});

test("the meter is not an app on the microphone, so the chip and the meter do not keep each other alive", () => {
    const AS = require("../lib/audiostreams.js");
    const link = props => ({ active: true, source: { cls: "Audio/Source", name: "mic.usb", muted: false }, target: { cls: "Stream/Input/Audio", props } });
    const meter = link({ "application.name": "sell-meter", "application.process.binary": "pacat", "media.name": "Peak detect" });
    const app = link({ "application.name": "Discord", "application.process.binary": "discord", "media.name": "record" });
    assert.deepEqual(P.usage([app, meter], [], AS.streamInfo).mic, ["Discord"]);
    const after = P.usage([meter], [], AS.streamInfo);
    assert.deepEqual([after.mic, after.micSources, P.summary(after)], [[], [], null]);
});
