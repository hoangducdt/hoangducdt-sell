const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/powertimer.js");

const T0 = 1_800_000_000_000;

test("plan: an action after N minutes (absolute end time); bad input → null", () => {
    assert.deepEqual(P.plan("poweroff", 30, T0), { action: "poweroff", endsAt: T0 + 30 * 60e3, total: 30 * 60 });
    assert.equal(P.plan("format-disk", 5, T0), null);
    assert.equal(P.plan("reboot", 0, T0), null);
    assert.equal(P.plan("reboot", -3, T0), null);
    assert.equal(P.plan("lock", 2000, T0), null);
    assert.deepEqual(P.ACTIONS.map(a => a.id), ["poweroff", "reboot", "lock", "suspend"]);
});

test("step: counts down, warns once 60 s before (not for lock), fires at the end", () => {
    const s = P.plan("poweroff", 2, T0);
    let r = P.step(s, T0 + 30e3, false);
    assert.deepEqual(r, { remaining: 90, warn: false, fire: false });
    r = P.step(s, T0 + 60e3, false);
    assert.equal(r.warn, true);
    assert.equal(P.step(s, T0 + 61e3, true).warn, false);
    r = P.step(s, T0 + 120e3, true);
    assert.deepEqual(r, { remaining: 0, warn: false, fire: true });
    assert.equal(P.step(P.plan("lock", 1, T0), T0 + 30e3, false).warn, false);
    assert.equal(P.step(null, T0, false), null);
});

test("step: overdue by more than 5 min (suspended, shell off) → missed, not fired", () => {
    const s = P.plan("reboot", 1, T0);
    assert.equal(P.step(s, T0 + 60e3 + 4 * 60e3, true).fire, true);
    const r = P.step(s, T0 + 60e3 + 6 * 60e3, true);
    assert.equal(r.fire, false);
    assert.equal(r.missed, true);
});

test("restore: a saved plan is kept only if well-formed", () => {
    const s = P.plan("suspend", 10, T0);
    assert.deepEqual(P.restore(JSON.parse(JSON.stringify(s))), s);
    assert.equal(P.restore({ action: "rm", endsAt: T0, total: 5 }), null);
    assert.equal(P.restore({ action: "lock", endsAt: "x", total: 5 }), null);
    assert.equal(P.restore(null), null);
});

test("command: what each action runs (lock is the shell's own)", () => {
    assert.deepEqual(P.command("poweroff"), ["systemctl", "poweroff"]);
    assert.deepEqual(P.command("reboot"), ["systemctl", "reboot"]);
    assert.deepEqual(P.command("suspend"), ["systemctl", "suspend"]);
    assert.equal(P.command("lock"), null);
});

test("minutesUntil: a clock time today, or tomorrow once it has passed", () => {
    const at = (h, m, s) => new Date(2026, 11, 4, h, m, s || 0).getTime();
    assert.equal(P.minutesUntil(10 * 60 + 20, at(9, 0)), 80);
    assert.equal(P.minutesUntil(10 * 60 + 20, at(10, 19, 30)), 0.5);
    assert.equal(P.minutesUntil(10 * 60 + 20, at(10, 20)), 24 * 60);
    assert.equal(P.minutesUntil(10 * 60 + 20, at(23, 0)), 11 * 60 + 20);
    assert.equal(P.minutesUntil(0, at(23, 59)), 1);
    assert.equal(P.minutesUntil(null, at(9, 0)), null);
    assert.equal(P.minutesUntil(24 * 60, at(9, 0)), null);
    assert.equal(P.minutesUntil(-1, at(9, 0)), null);
});

test("a plan from minutesUntil fits within MAX_MINUTES", () => {
    const now = new Date(2026, 11, 4, 10, 20, 0).getTime();
    assert.ok(P.plan("poweroff", P.minutesUntil(10 * 60 + 20, now), now));
});

test("pause keeps the time left; resume moves the end time on; a paused plan never fires", () => {
    const p = P.plan("poweroff", 10, 0);
    const q = P.pause(p, 4 * 60 * 1000);
    assert.equal(q.left, 6 * 60);
    assert.equal(q.paused, true);
    const far = P.step(q, 60 * 60 * 1000, false);
    assert.deepEqual(far, { remaining: 6 * 60, warn: false, fire: false });
    const r = P.resume(q, 60 * 60 * 1000);
    assert.equal(r.paused, undefined);
    assert.equal(r.endsAt, 60 * 60 * 1000 + 6 * 60 * 1000);
    assert.equal(r.total, p.total);
    assert.equal(P.pause(q, 0), q);
    assert.equal(P.resume(p, 0), p);
    assert.deepEqual(P.restore(JSON.parse(JSON.stringify(q))), q);
    assert.equal(P.restore({ action: "poweroff", paused: true, left: -1, total: 600 }), null);
});

test("step: overdue (asleep, shell off) and never warned → warn now and give a minute more; lock still at once (B14)", () => {
    for (const a of ["poweroff", "reboot", "suspend"]) {
        const s = P.plan(a, 1, T0), now = s.endsAt + 120e3;
        const r = P.step(s, now, false);
        assert.equal(r.fire, false, a + " fired with no warning");
        assert.equal(r.warn, true, a);
        assert.equal(r.endsAt, now + 60e3, a);
        const later = Object.assign({}, s, { endsAt: r.endsAt });
        assert.equal(P.step(later, now + 30e3, true).fire, false);
        assert.equal(P.step(later, now + 60e3, true).fire, true, a + " after the minute");
    }
    assert.equal(P.step(P.plan("reboot", 1, T0), T0 + 60e3 + 4 * 60e3, true).fire, true, "warned before: as it was");
    const lock = P.step(P.plan("lock", 1, T0), T0 + 60e3 + 120e3, false);
    assert.equal(lock.fire, true);
    assert.equal(lock.endsAt, undefined);
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/PowerTimer.qml"), "utf8");
    assert.match(src, /if \(r\.endsAt\) \{ root\.plan = Object\.assign\(\{\}, root\.plan, \{ endsAt: r\.endsAt \}\); root\.save\(\); \}/);
});
