// 6.10: opening an app that already has a window jumps to it; again → the next of its windows.
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/launcher.js");

const ts = s => ({ secs: s, nanos: 0 });
const wins = [
    { id: 1, app_id: "firefox", focus_timestamp: ts(10) },
    { id: 2, app_id: "kitty", focus_timestamp: ts(30) },
    { id: 3, app_id: "Firefox", focus_timestamp: ts(20) },
    { id: 4, app_id: "org.gnome.Nautilus", focus_timestamp: ts(5) }
];

test("launchTarget: no window of the app → null (launch it)", () => {
    assert.equal(L.launchTarget({ id: "code" }, wins, 2), null);
    assert.equal(L.launchTarget({ id: "" }, wins, 2), null);
    assert.equal(L.launchTarget(null, wins, 2), null);
});

test("launchTarget: the most recently used window of the app (app_id by id or StartupWMClass, any case)", () => {
    assert.equal(L.launchTarget({ id: "firefox" }, wins, 2), 3);
    assert.equal(L.launchTarget({ id: "nautilus", startupClass: "org.gnome.Nautilus" }, wins, 2), 4);
});

test("launchTarget: one of its windows focused → cycles to the next (wraps)", () => {
    assert.equal(L.launchTarget({ id: "firefox" }, wins, 3), 1);
    assert.equal(L.launchTarget({ id: "firefox" }, wins, 1), 3);
    assert.equal(L.launchTarget({ id: "kitty" }, wins, 2), 2);
});
