const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/proc.js");

// a watcher that dies at once, again and again
function deaths(n, opts, life) {
    let st = { fails: 0, since: 0 }, now = 0;
    const delays = [];
    for (let i = 0; i < n; i++) {
        st.since = now; now += life;                 // ran `life` ms, then exited
        const r = P.restartPlan(st, now, opts);
        delays.push(r.delay);
        st = { fails: r.fails, since: 0 };
        if (r.delay < 0) break;
        now += r.delay;
    }
    return delays;
}

test("restartPlan: grows from base, capped, never every few seconds forever (Clipboard, 5.66)", () => {
    const d = deaths(10, { base: 3000, cap: 60000 }, 10);
    assert.deepEqual(d, [3000, 6000, 12000, 24000, 48000, 60000, 60000, 60000, 60000, 60000]);
});

test("restartPlan: gives up after max failures in a row", () => {
    const d = deaths(10, { base: 15000, cap: 15000, max: 5 }, 10);
    assert.deepEqual(d, [15000, 15000, 15000, 15000, 15000, -1]);
});

test("restartPlan: a run that lasted is a fresh start — five udisks restarts over a day keep it watched (Drives, 5.66)", () => {
    const d = deaths(20, { base: 15000, cap: 15000, max: 5, healthyMs: 60000 }, 3600000);
    assert.equal(d.length, 20);
    assert.ok(d.every(x => x === 15000));
});

test("restartPlan: bad state or options → first-failure delay", () => {
    const r = P.restartPlan(null, 0, {});
    assert.equal(r.fails, 1);
    assert.ok(r.delay > 0);
});

test("notifyArgv: one app name for every shell notification (5.69), urgency / icon / actions as flags", () => {
    assert.deepEqual(P.notifyArgv("Hết giờ!", "Pomodoro"), ["notify-send", "-a", P.APP, "--", "Hết giờ!", "Pomodoro"]);
    assert.deepEqual(P.notifyArgv("A", "", { urgency: "critical", icon: "alarm" }), ["notify-send", "-a", P.APP, "-u", "critical", "-i", "alarm", "--", "A"]);
    assert.deepEqual(P.notifyArgv("A", "b", { actions: ["open=Mở"] }), ["notify-send", "-a", P.APP, "-A", "open=Mở", "--", "A", "b"]);
    assert.equal(P.APP, "Hoàng Đức Sell");
    // "--": a summary / body starting with "-" is never read as a flag
    assert.deepEqual(P.notifyArgv("-x", "-y").slice(-3), ["--", "-x", "-y"]);
});
