// audit 6 R3#L3: a screen plugged in could get the default widgets before niri's answer naming its
// monitor came in (the ids were those from before the plug) — a known monitor on a new port then
// looked new. The widgets wait for an answer asked after the last screen change.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Widgets: default widgets for a new screen wait for monitor ids asked after the screen change", () => {
    const w = fs.readFileSync(path.join(__dirname, "../services/Widgets.qml"), "utf8");
    assert.match(w, /running: Config\.loadedOk && Config\.screenIdsFresh &&/);
    const c = fs.readFileSync(path.join(__dirname, "../config/Config.qml"), "utf8");
    assert.match(c, /screenIdsFresh: screenIdsReady && idsGen === screensGen/);
    assert.match(c, /onStarted: root\.askedGen = root\.screensGen/);
});
