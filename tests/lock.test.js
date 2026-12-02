const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lock.js");

test("failDelay: free tries, then a growing wait (capped)", () => {
    assert.equal(L.failDelay(0), 0);
    assert.equal(L.failDelay(2), 0);
    assert.equal(L.failDelay(3), 5);
    assert.equal(L.failDelay(4), 10);
    assert.equal(L.failDelay(50), 60);
});

// A lock surface plays its video only while it is on screen: the preview window exists all the time
// (hidden, 0×0), and asking for a copy at 0×0 played the original file (4K60) unseen, all day.
test("videoPlay: nothing while hidden or 0×0, the scaled copy on screen, the clip in Settings", () => {
    const L = require("../lib/lock.js");
    const on = { kind: "video", interactive: true, shown: true, settingsOpen: false, w: 1920, h: 1080 };
    assert.equal(L.videoPlay(on), "scaled");
    assert.equal(L.videoPlay({ ...on, shown: false }), "");
    assert.equal(L.videoPlay({ ...on, w: 0, h: 0 }), "");
    assert.equal(L.videoPlay({ ...on, kind: "image" }), "");
    assert.equal(L.videoPlay({ ...on, interactive: false }), "");
    assert.equal(L.videoPlay({ ...on, interactive: false, settingsOpen: true }), "clip");
    assert.equal(L.videoPlay({ ...on, interactive: false, settingsOpen: true, shown: false }), "");
});

test("lock preview: the hidden preview window's surface is told it is not shown", () => {
    const fs = require("node:fs");
    const lock = fs.readFileSync(__dirname + "/../modules/lock/Lock.qml", "utf8");
    const surf = fs.readFileSync(__dirname + "/../modules/lock/LockSurface.qml", "utf8");
    assert.match(lock, /id: previewSurf[\s\S]{0,200}shown: root\.previewing/);
    assert.match(surf, /LK\.videoPlay\(/);
});
