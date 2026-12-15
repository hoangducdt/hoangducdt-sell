// 6.35: tasks with a due time and a priority, in the notes' Markdown task lines:
// "- [ ] !! call the bank @2026-12-20 15:00" — added with a quick line ("in 5d at 15:00 > task"),
// shown sorted (priority, then due), reminded once when due.
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/todos.js");

const NOW = new Date(2026, 11, 15, 10, 0).getTime();   // Tue 15 Dec 2026 10:00
const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();

test("quick: due phrases and priority → a task line", () => {
    assert.equal(T.quick("in 5d at 15:00 > gọi ngân hàng", NOW), "- [ ] gọi ngân hàng @2026-12-20 15:00");
    assert.equal(T.quick("in 2h > uống thuốc", NOW), "- [ ] uống thuốc @2026-12-15 12:00");
    assert.equal(T.quick("in 30m > tea", NOW), "- [ ] tea @2026-12-15 10:30");
    assert.equal(T.quick("tomorrow at 9 > họp", NOW), "- [ ] họp @2026-12-16 09:00");
    assert.equal(T.quick("mai 9:30 > họp", NOW), "- [ ] họp @2026-12-16 09:30");
    assert.equal(T.quick("at 15:00 > nộp báo cáo", NOW), "- [ ] nộp báo cáo @2026-12-15 15:00");
    assert.equal(T.quick("at 8:00 > chạy bộ", NOW), "- [ ] chạy bộ @2026-12-16 08:00", "a time already past today → tomorrow");
    assert.equal(T.quick("2026-12-24 > quà", NOW), "- [ ] quà @2026-12-24");
    assert.equal(T.quick("!! in 1d > gia hạn thẻ", NOW), "- [ ] !! gia hạn thẻ @2026-12-16 10:00");
    assert.equal(T.quick("!!! sửa lỗi gấp", NOW), "- [ ] !!! sửa lỗi gấp");
    assert.equal(T.quick("chỉ là việc", NOW), "- [ ] chỉ là việc");
    assert.equal(T.quick("nonsense when > task", NOW), "- [ ] task", "an unknown phrase: no due, the task kept");
    assert.equal(T.quick("   ", NOW), null);
    assert.equal(T.quick("in 5d >  ", NOW), null);
});

test("meta: title, due (date only = 09:00), priority", () => {
    assert.deepEqual(T.meta("!! gọi ngân hàng @2026-12-20 15:00"), { title: "gọi ngân hàng", due: at(20, 15, 0), allDay: false, prio: 2 });
    assert.deepEqual(T.meta("quà @2026-12-24"), { title: "quà", due: at(24, 9, 0), allDay: true, prio: 0 });
    assert.deepEqual(T.meta("email a@b.com"), { title: "email a@b.com", due: 0, allDay: false, prio: 0 });
    assert.deepEqual(T.meta("!!!! x"), { title: "!!!! x", due: 0, allDay: false, prio: 0 });
});

test("sorted: not done first, by priority, then due (none last), then as written", () => {
    const note = ["- [ ] a", "- [x] !!! done", "- [ ] b @2026-12-16 09:00", "- [ ] !! c", "- [ ] d @2026-12-15 11:00", "- [ ] ! e @2026-12-30"].join("\n");
    assert.deepEqual(T.sorted(T.parse(note)).map(t => T.meta(t.text).title), ["c", "e", "d", "b", "a", "done"]);
});

test("reminders: due now (within a day) and not yet reminded; next = the soonest future one", () => {
    const tasks = T.parse(["- [ ] past @2026-12-15 09:30", "- [ ] old @2026-12-10 09:00", "- [x] done @2026-12-15 09:00", "- [ ] soon @2026-12-15 10:20", "- [ ] later @2026-12-16"].join("\n"));
    let r = T.reminders(tasks, NOW, {});
    assert.deepEqual(r.due.map(t => t.title), ["past"]);
    assert.equal(r.next, at(15, 10, 20));
    const fired = { [T.remindKey(r.due[0])]: true };
    r = T.reminders(tasks, NOW, fired);
    assert.deepEqual(r.due, []);
    assert.equal(T.reminders([], NOW, {}).next, 0);
});

test("dueLabel: overdue / today hh:mm / date", () => {
    assert.equal(T.dueLabel(at(15, 9, 0), false, NOW).overdue, true);
    assert.equal(T.dueLabel(at(15, 15, 0), false, NOW).text, "15:00");
    assert.equal(T.dueLabel(at(20, 15, 0), false, NOW).text, "20/12 15:00");
    assert.equal(T.dueLabel(at(24, 9, 0), true, NOW).text, "24/12");
});
