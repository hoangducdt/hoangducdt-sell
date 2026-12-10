const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/logind.js");

test("sessionPath: from gdbus call GetSession output", () => {
    assert.equal(G.sessionPath("(objectpath '/org/freedesktop/login1/session/_32',)\n"), "/org/freedesktop/login1/session/_32");
    assert.equal(G.sessionPath("Error: nope"), "");
});

test("signal: Lock for our session, PrepareForSleep(true); never Unlock (only the password unlocks)", () => {
    const me = "/org/freedesktop/login1/session/_32";
    assert.equal(G.signal("/org/freedesktop/login1/session/_32: org.freedesktop.login1.Session.Lock ()", me), "lock");
    assert.equal(G.signal("/org/freedesktop/login1/session/_35: org.freedesktop.login1.Session.Lock ()", me), null);   // another session
    assert.equal(G.signal("/org/freedesktop/login1/session/_32: org.freedesktop.login1.Session.Unlock ()", me), null);
    assert.equal(G.signal("/org/freedesktop/login1: org.freedesktop.login1.Manager.PrepareForSleep (true,)", me), "sleep");
    assert.equal(G.signal("/org/freedesktop/login1: org.freedesktop.login1.Manager.PrepareForSleep (false,)", me), "wake");
    assert.equal(G.signal("Monitoring signals from all objects owned by org.freedesktop.login1", me), null);
    assert.equal(G.signal("/org/freedesktop/login1/session/_32: org.freedesktop.login1.Session.Lock ()", ""), null);   // our path not known yet: ignore
});

test("sleepStep: the delay inhibitor is let go only once the lock is up (or after a fallback), retaken on wake / monitor restart", () => {
    let s = G.SLEEP0;
    assert.equal(G.holdInhibitor(s, true), true);
    s = G.sleepStep(s, "sleep");                       // first sleep: still held while the lock comes up
    assert.equal(G.holdInhibitor(s, true), true);
    s = G.sleepStep(s, "secured");                     // compositor confirmed the lock → let the machine sleep
    assert.equal(G.holdInhibitor(s, true), false);
    s = G.sleepStep(s, "wake");
    assert.equal(G.holdInhibitor(s, true), true);
    s = G.sleepStep(G.sleepStep(G.SLEEP0, "sleep"), "timeout");   // lock never confirmed: don't block sleep
    assert.equal(G.holdInhibitor(s, true), false);
    assert.equal(G.holdInhibitor(G.sleepStep(s, "restart"), true), true);   // a missed wake can't leave it off
    assert.equal(G.holdInhibitor(G.SLEEP0, false), false);                // the setting off: never held
    assert.deepEqual(G.sleepStep(G.SLEEP0, "secured"), G.SLEEP0);          // an ordinary lock changes nothing
});
