// A widget that refreshes on a timer draws one frame per refresh, not an animation: every frame of the
// desktop widget makes niri recompose the output (blur passes included), so a 2 s gauge animation kept
// the GPU at 10–20 % and the GPU reading itself jumped by the frames it caught (15 → 23 → 31 %).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("CircularProgress can be told not to animate its value", () => {
    const s = src("components/CircularProgress.qml");
    assert.match(s, /property bool animated: true/);
    assert.match(s, /Behavior on value \{[^}]*enabled: root\.animated/);
});

test("the usage widget refreshes without animating (rings, bars)", () => {
    const s = src("modules/widgets/UsageWidget.qml");
    assert.match(s, /CircularProgress \{[^}]*animated: false/);
    assert.doesNotMatch(s, /Behavior on width/);
});

test("dashboard orbit: stepped ~10 times a second, not a JS re-placement of every planet each frame", () => {
    const s = src("modules/dashboard/Overview.qml");
    assert.doesNotMatch(s, /NumberAnimation on angle/);
    const m = s.match(/Timer \{[^}]*interval: (\d+)[^}]*centre\.angle/);
    assert.ok(m, "no stepping Timer");
    assert.ok(+m[1] >= 80, m[1]);
    assert.match(m[0], /running: root\.want && !satHover\.hovered && !Theme\.performance/);
});
