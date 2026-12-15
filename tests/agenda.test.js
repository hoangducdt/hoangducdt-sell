// 6.48: calendar & tasks in the launcher ("%"): open tasks of the notes, then the coming events;
// typing searches both by name; Enter ticks a task / opens an event's meeting link.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/agenda.js");

const now = new Date(2026, 11, 16, 10, 0).getTime();
const notes = "# notes\n- [ ] !! gọi Lan @2026-12-17\n- [x] mua sữa\nplain\n- [ ] viết báo cáo";
const occs = [
    { uid: "a", title: "Họp nhóm", location: "P1", start: new Date(2026, 11, 16, 14, 0).getTime(), end: new Date(2026, 11, 16, 15, 0).getTime(), allDay: false, link: "https://meet.example/x" },
    { uid: "b", title: "Sinh nhật", location: "", start: new Date(2026, 11, 20).getTime(), end: new Date(2026, 11, 21).getTime(), allDay: true, link: "" }
];

test("items: open tasks (priority, due), then events by start; done tasks only when searching", () => {
    const it = A.items(notes, occs, "", now);
    assert.deepEqual(it.map(x => x.kind + ":" + x.title), ["task:gọi Lan", "task:viết báo cáo", "event:Họp nhóm", "event:Sinh nhật"]);
    assert.equal(it[0].line, 1);
    assert.equal(it[0].prio, 2);
    assert.ok(it[0].due > 0);
    assert.ok(A.items(notes, occs, "sữa", now).some(x => x.title === "mua sữa" && x.done));
});

test("items: an event already over is left out; one under way stays", () => {
    const past = [{ uid: "p", title: "Xong rồi", start: now - 7200e3, end: now - 3600e3, allDay: false, link: "" },
                  { uid: "q", title: "Đang họp", start: now - 600e3, end: now + 600e3, allDay: false, link: "" }];
    assert.deepEqual(A.items("", past, "", now).map(x => x.title), ["Đang họp"]);
});

test("hay: what a search looks at — title, place", () => {
    assert.equal(A.hay({ kind: "event", title: "Họp nhóm", location: "P1" }), "Họp nhóm P1");
    assert.equal(A.hay({ kind: "task", title: "viết báo cáo" }), "viết báo cáo");
});

test("when: event time / day; all-day; over several days", () => {
    assert.equal(A.when(occs[0], now), "14:00–15:00");
    assert.equal(A.when(occs[1], now), "20/12");
    const multi = { start: new Date(2026, 11, 18).getTime(), end: new Date(2026, 11, 21).getTime(), allDay: true };
    assert.equal(A.when(multi, now), "18/12–20/12");
    const tomorrow = { start: new Date(2026, 11, 17, 9, 30).getTime(), end: new Date(2026, 11, 17, 10, 0).getTime(), allDay: false };
    assert.equal(A.when(tomorrow, now), "17/12 09:30–10:00");
});
