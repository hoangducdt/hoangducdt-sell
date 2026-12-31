const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const N = require("../lib/notifs.js");
const P = require("../lib/privacy.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("bar: a crossed bell only when the user turned Do Not Disturb on, the tooltip says why it is quiet", () => {
    const b = src("modules/bar/ControlButton.qml");
    assert.match(b, /icon: Notifs\.dnd \? "notifications_off" : "tune"/);
    assert.match(b, /Notifs\.quietWhy/);
    assert.match(src("modules/syspanel/NotificationHistory.qml"), /visible: Notifs\.silenced[\s\S]*Notifs\.showAnyway\(\)/);
    assert.match(src("services/Notifs.qml"), /onReasonKeyChanged: \{\n\s*skips = Nf\.keepSkips\(skips, reasonKey\.split\(" "\)\);/, "reasons still holds the previous value while this runs");
    assert.match(src("shell.qml"), /function state\(\): string \{ return JSON\.stringify\(Notifs\.state\(\)\); \}/);
});

test("every reason for going quiet by itself is named, and is gone when it ends", () => {
    assert.deepEqual(N.autoReasons({}, {}), []);
    assert.deepEqual(N.autoReasons({ recording: true, sharing: [4, 9], mirror: true, fullscreen: true, quiet: true }, {}), ["recording", "sharing#4", "sharing#9", "mirror", "quiet"]);
    assert.deepEqual(N.autoReasons({ sharing: [4], mirror: true, fullscreen: true }, { dndWhileRecording: false, dndFullscreen: true }), ["fullscreen"]);
    assert.equal(N.reasonText("sharing#4", ["Discord"]).text, "Tạm im vì %1 đang chia sẻ màn hình");
    assert.equal(N.reasonText("sharing", ["Discord", "OBS"]).arg, "Discord, OBS");
    assert.equal(N.reasonText("sharing", []).text, "Tạm im vì có ứng dụng đang chia sẻ màn hình");
    for (const r of ["recording", "mirror", "fullscreen", "quiet"]) assert.match(N.reasonText(r, []).text, /^Tạm im vì /, r);
    assert.equal(N.reasonText("", []).text, "");
});

test("every reason the button skips is written out, once each", () => {
    assert.deepEqual(N.reasonTexts(["recording", "sharing#4", "sharing#9", "quiet"], ["Discord"]), [
        { text: "Tạm im vì đang quay màn hình", arg: "" }, { text: "Tạm im vì %1 đang chia sẻ màn hình", arg: "Discord" }, { text: "Tạm im vì đang trong giờ yên lặng", arg: "" }]);
    assert.deepEqual(N.reasonTexts([], []), []);
    const s = src("services/Notifs.qml");
    assert.match(s, /quietTexts: Nf\.reasonTexts\(quietReasons,/);
    assert.match(s, /function showAnyway\(\): void \{ skips = reasons\.slice\(\); \}/);
});

test("showing notifications anyway lasts only until that recording or sharing ends", () => {
    let skip = N.keepSkips(["sharing"], ["sharing"]);
    assert.deepEqual(N.withoutSkipped(["sharing"], skip), []);
    assert.deepEqual(N.withoutSkipped(["sharing", "quiet"], skip), ["quiet"], "a new reason still counts");
    skip = N.keepSkips(skip, []);
    assert.deepEqual(N.withoutSkipped(["sharing"], skip), ["sharing"], "the next sharing is quiet again");
    assert.deepEqual(N.withoutSkipped(["sharing#4", "sharing#9"], ["sharing#4"]), ["sharing#9"], "a second app that starts sharing is quiet");
});

test("the app that receives the screen is named and is not taken for a camera user", () => {
    const link = (cls, name, app) => ({ active: true, source: { cls, name }, target: { cls: "Stream/Input/Video", props: { "application.name": app } } });
    const info = p => ({ name: p["application.name"] });
    const casts = [{ stream_id: 1, is_active: true, target: { Output: { name: "DP-1" } } }];
    const u = P.usage([link("Stream/Output/Video", "niri", "Discord"), link("Video/Source", "v4l2_input.cam", "Zoom")], casts, info);
    assert.deepEqual(u.viewers, ["Discord"]);
    assert.deepEqual(u.camera, ["Zoom"]);
    assert.deepEqual(P.usage([link("Video/Source", "niri", "OBS")], casts, info).viewers, ["OBS"]);
});
