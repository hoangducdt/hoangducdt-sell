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

// Inline reply (5.58): the server says it supports it; a notification that offers it shows a reply
// field on its popup (the popup can take the keyboard then), the popup does not time out while a
// reply is being typed, and the reply goes only to that notification — never to a log.
test("inline reply: advertised, shown only when offered, keeps the popup, not logged", () => {
    const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.match(rd("services/Notifs.qml"), /inlineReplySupported: true/);
    const card = rd("modules/notifications/NotificationCard.qml");
    assert.match(card, /visible: root\.modelData\.hasInlineReply/);
    assert.match(card, /root\.modelData\.sendInlineReply\(/);
    assert.match(card, /if \(!t \|\| !root\.modelData\.hasInlineReply\) return;/);
    assert.match(card, /running: root\.lifetime > 0 && !root\.hovered && !root\.replying/);
    assert.match(card, /inlineReplyPlaceholder/);
    assert.doesNotMatch(card, /console\.(log|info|warn)/);
    assert.match(rd("modules/notifications/Toasts.qml"), /WlrLayershell\.keyboardFocus: Notifs\.toasts\.some\(n => n\.hasInlineReply\) \? WlrKeyboardFocus\.OnDemand : WlrKeyboardFocus\.None/);
});

// audit 7 R1#L7: Shift+Delete in the history cleared everything at once — it now asks for a second press
test("notification history: Shift+Delete clears only when pressed again within a few seconds", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "modules/syspanel/NotificationHistory.qml"), "utf8");
    assert.doesNotMatch(src, /sequence: "Shift\+Delete"; onActivated: Notifs\.clear\(\)/);
    assert.match(src, /sequence: "Shift\+Delete"; onActivated: \{ if \(histRoot\.clearArmed\) \{ histRoot\.clearArmed = false; Notifs\.clear\(\); \} else histRoot\.clearArmed = true; \}/);
    assert.match(src, /Nhấn Shift\+Delete lần nữa để xoá hết/);
});
