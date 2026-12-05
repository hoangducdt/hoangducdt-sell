const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// `clip: true` cuts to the bounding box, not the radius: a square picture showed its corners outside
// the round icon disc, and a wide one (a screenshot) was squashed. The picture needs a
// ClippingRectangle (rounded clip), aspect crop, and a small decode size.
test("notification card: the picture is clipped to the round disc, cropped, decoded small", () => {
    const src = fs.readFileSync(path.join(__dirname, "../components/NotifIcon.qml"), "utf8");
    const m = /ClippingRectangle \{[\s\S]*?\n {4}\}/.exec(src);
    assert.ok(m, "picture sits in a ClippingRectangle");
    assert.match(m[0], /radius: width \/ 2/);
    assert.match(m[0], /fillMode: Image\.PreserveAspectCrop/);
    assert.match(m[0], /sourceSize:/);
    assert.match(m[0], /root\.source/);
});

test("notification icon: toasts and history both use NotifIcon (no second copy of the picture logic)", () => {
    for (const f of ["modules/notifications/NotificationCard.qml", "modules/syspanel/NotificationHistory.qml"]) {
        const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
        assert.match(src, /NotifIcon \{/, f);
        assert.doesNotMatch(src, /PreserveAspectCrop|readonly property bool picture/, f);
    }
});
