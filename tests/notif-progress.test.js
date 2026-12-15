const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const Nf = require("../lib/notifs.js");

test("progress: the value hint as 0–100, -1 without one", () => {
    assert.strictEqual(Nf.progress({ value: 42 }), 42);
    assert.strictEqual(Nf.progress({ value: 150 }), 100);
    assert.strictEqual(Nf.progress({ value: -5 }), 0);
    assert.strictEqual(Nf.progress({ value: "37.6" }), 38);
    assert.strictEqual(Nf.progress({ value: "x" }), -1);
    assert.strictEqual(Nf.progress({}), -1);
    assert.strictEqual(Nf.progress(null), -1);
});

test("running: only below 100 keeps the popup up", () => {
    assert.strictEqual(Nf.running({ value: 0 }), true);
    assert.strictEqual(Nf.running({ value: 99 }), true);
    assert.strictEqual(Nf.running({ value: 100 }), false);
    assert.strictEqual(Nf.running({}), false);
});

test("card: a progress bar, no timeout while running; history follows replaced notifications", () => {
    const card = fs.readFileSync(__dirname + "/../modules/notifications/NotificationCard.qml", "utf8");
    assert.match(card, /Nf\.progress\(root\.modelData\.hints\)/);
    assert.match(card, /Nf\.running\(root\.modelData\.hints\) \? 0 :/);
    const svc = fs.readFileSync(__dirname + "/../services/Notifs.qml", "utf8");
    assert.match(svc, /n\.hintsChanged\.connect/);
});
