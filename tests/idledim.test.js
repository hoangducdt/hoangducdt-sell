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
