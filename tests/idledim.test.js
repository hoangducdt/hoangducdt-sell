const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/idledim.js");

test("idledim: the dim starts dimSeconds before an event N minutes idle; 0 = no dim", () => {
    assert.equal(D.dimAt(10, 30), 570);     // screen off after 10 min → dim at 9:30
    assert.equal(D.dimAt(1, 30), 30);
    assert.equal(D.dimAt(0, 30), 0);        // the event is off
    assert.equal(D.dimAt(5, 0), 0);         // dimming is off
    assert.equal(D.dimAt(1, 60), 0);        // no room before the event
    assert.equal(D.dimAt(1, 90), 0);
});

test("idledim: the lock dims too (Idle.qml watches idle.lockMinutes, not only the screen-off time)", () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "../services/Idle.qml"), "utf8");
    assert.match(src, /D\.dimAt\(root\.lockAfter, root\.dimSeconds\)/);
    assert.match(src, /D\.dimAt\(root\.screenOff, root\.dimSeconds\)/);
});

// 5.79: own idle timings on battery
test("effective: plugged in → the plugged-in timings; on battery only when idle.battery.enabled", () => {
    const ac = { screenOffMinutes: 10, dimSeconds: 30, suspendMinutes: 0, lockMinutes: 0 };
    const bat = { enabled: true, screenOffMinutes: 3, dimSeconds: 15, suspendMinutes: 10, lockMinutes: 5 };
    assert.deepEqual(D.effective(ac, bat, false), ac);
    assert.deepEqual(D.effective(ac, bat, true), { screenOffMinutes: 3, dimSeconds: 15, suspendMinutes: 10, lockMinutes: 5 });
    assert.deepEqual(D.effective(ac, Object.assign({}, bat, { enabled: false }), true), ac);
    assert.deepEqual(D.effective(ac, null, true), ac);
});

test("effective: a missing or bad battery value keeps the plugged-in one; bad values become 0", () => {
    const ac = { screenOffMinutes: 10, dimSeconds: 30, suspendMinutes: 0, lockMinutes: "x" };
    const r = D.effective(ac, { enabled: true, screenOffMinutes: -1, dimSeconds: "20" }, true);
    assert.deepEqual(r, { screenOffMinutes: 10, dimSeconds: 20, suspendMinutes: 0, lockMinutes: 0 });
});
