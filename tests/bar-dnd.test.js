// found checking 5.46 for real (2026-12-10): nothing on the bar said notifications were held back —
// by hand (Không làm phiền) or by itself (quiet hours, recording, fullscreen): the control centre
// button shows a muted bell then.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("bar: the control centre button shows a muted bell while notifications are held back", () => {
    assert.match(src("services/Notifs.qml"), /readonly property bool silenced: dnd \|\| autoDnd/);
    const b = src("modules/bar/ControlButton.qml");
    assert.match(b, /icon: Notifs\.silenced \? "notifications_off" : "tune"/);
    assert.match(b, /Notifs\.silenced \?[^\n]*Không làm phiền/);
});
