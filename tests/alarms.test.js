// 6.14 alarms: a clock time, repeated on chosen weekdays (none = once), snooze.
process.env.TZ = "Asia/Ho_Chi_Minh";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/alarms.js");

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();   // 2026-12-14 is a Monday

test("normalize: bad entries dropped, days sorted and unique, ids kept", () => {
    assert.deepEqual(A.normalize([{ id: "a", time: "7:05", days: [5, 1, 1], on: true, label: "Dậy" },
                                  { id: "b", time: "25:00" }, null, { time: "06:30" }]),
        [{ id: "a", time: "07:05", days: [1, 5], on: true, label: "Dậy" }]);
});

test("nextFire / prevFire: once → the next such clock time; repeating → only on its weekdays", () => {
    const once = { id: "o", time: "07:00", days: [], on: true };
    assert.equal(A.nextFire(once, at(2026, 12, 14, 6, 0)), at(2026, 12, 14, 7, 0));
    assert.equal(A.nextFire(once, at(2026, 12, 14, 7, 0)), at(2026, 12, 15, 7, 0));
    const fri = { id: "f", time: "07:00", days: [5], on: true };
    assert.equal(A.nextFire(fri, at(2026, 12, 14, 8, 0)), at(2026, 12, 18, 7, 0));
    assert.equal(A.prevFire(fri, at(2026, 12, 14, 8, 0)), at(2026, 12, 11, 7, 0));
});

test("due: fires when its time passed since the last check — late after a suspend, not over 30 min", () => {
    const a = [{ id: "x", time: "07:00", days: [], on: true }, { id: "off", time: "07:00", days: [], on: false }];
    assert.deepEqual(A.due(a, at(2026, 12, 14, 6, 59), at(2026, 12, 14, 7, 0)).map(x => x.id), ["x"]);
    assert.deepEqual(A.due(a, at(2026, 12, 14, 7, 0), at(2026, 12, 14, 7, 1)), []);
    assert.deepEqual(A.due(a, at(2026, 12, 14, 6, 0), at(2026, 12, 14, 7, 20)).map(x => x.id), ["x"]);
    assert.deepEqual(A.due(a, at(2026, 12, 14, 6, 0), at(2026, 12, 14, 7, 31)), []);
});

test("afterFire: a once alarm turns itself off, a repeating one stays on", () => {
    const list = [{ id: "o", time: "07:00", days: [], on: true }, { id: "r", time: "07:00", days: [1], on: true }];
    assert.deepEqual(A.afterFire(list, ["o", "r"]).map(x => x.on), [false, true]);
});

test("upcoming: the earliest next ring of the alarms that are on", () => {
    const list = [{ id: "a", time: "09:00", days: [], on: true }, { id: "b", time: "08:00", days: [], on: true }, { id: "c", time: "07:30", days: [], on: false }];
    assert.deepEqual(A.upcoming(list, at(2026, 12, 14, 7, 0)), { id: "b", at: at(2026, 12, 14, 8, 0) });
    assert.equal(A.upcoming([], 0), null);
});

test("6.14.1: an alarm sound of its own (Settings → Sound: the user's file), ringing again until answered, at most a minute", () => {
    const S = require("../lib/sounds.js");
    assert.ok(S.eventOf("alarm"));
    assert.equal(A.ringing(1000, 1000 + 59000), true);
    assert.equal(A.ringing(1000, 1000 + 61000), false);
    assert.equal(A.ringing(0, 5000), false);
});
