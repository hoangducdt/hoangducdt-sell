const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../lib/ics.js");

const cal = (...ev) => "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + ev.map(e => "BEGIN:VEVENT\r\n" + e + "\r\nEND:VEVENT\r\n").join("") + "END:VCALENDAR\r\n";
const L = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();   // local time

test("ics: unfolding, escapes, params, UTC / local / all-day times, DTEND / DURATION / none", () => {
    const ev = I.parse(cal(
        "UID:a\r\nSUMMARY:Họp\\, nhóm\\nA\r\n  tiếp\r\nLOCATION;LANGUAGE=vi:\"Phòng 1\"\r\nDTSTART;TZID=Asia/Ho_Chi_Minh:20261203T090000\r\nDTEND;TZID=Asia/Ho_Chi_Minh:20261203T103000",
        "UID:b\r\nSUMMARY:Sinh nhật\r\nDTSTART;VALUE=DATE:20261205",
        "UID:c\r\nSUMMARY:Gọi\r\nDTSTART:20261203T020000Z\r\nDURATION:PT1H30M",
        "UID:d\r\nSUMMARY:Đã huỷ\r\nSTATUS:CANCELLED\r\nDTSTART:20261203T020000Z",
        "UID:e\r\nSUMMARY:Không ngày"));
    assert.deepEqual(ev.map(e => e.uid), ["a", "b", "c"]);
    assert.equal(ev[0].title, "Họp, nhóm\nA tiếp");
    assert.equal(ev[0].location, "\"Phòng 1\"");
    assert.equal(ev[0].start, L(2026, 12, 3, 9));
    assert.equal(ev[0].end, L(2026, 12, 3, 10, 30));
    assert.equal(ev[1].allDay, true);
    assert.equal(ev[1].start, L(2026, 12, 5));
    assert.equal(ev[1].end, L(2026, 12, 6));
    assert.equal(ev[2].start, Date.UTC(2026, 11, 3, 2));
    assert.equal(ev[2].end, Date.UTC(2026, 11, 3, 3, 30));
    assert.deepEqual(I.parse(""), []);
    assert.deepEqual(I.parse("BEGIN:VEVENT\nDTSTART:garbage\nEND:VEVENT"), []);
});

test("ics: occurrences in a window — overlap counts, sorted, recurring events expanded", () => {
    const ev = I.parse(cal(
        "UID:w\r\nSUMMARY:Tập\r\nDTSTART:20261201T180000\r\nDTEND:20261201T190000\r\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4",
        "UID:d\r\nSUMMARY:Thuốc\r\nDTSTART:20261130T080000\r\nRRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261206T000000\r\nEXDATE:20261202T080000",
        "UID:m\r\nSUMMARY:Họp tháng\r\nDTSTART:20261008T090000\r\nRRULE:FREQ=MONTHLY;BYDAY=2TU",
        "UID:y\r\nSUMMARY:Kỷ niệm\r\nDTSTART;VALUE=DATE:20200229\r\nRRULE:FREQ=YEARLY",
        "UID:span\r\nSUMMARY:Đi xa\r\nDTSTART;VALUE=DATE:20261128\r\nDTEND;VALUE=DATE:20261202"));
    const o = I.occurrences(ev, L(2026, 12, 1), L(2026, 12, 15), 100);
    assert.deepEqual(o.map(x => x.title + "@" + new Date(x.start).getDate()),
        ["Đi xa@28", "Tập@1", "Tập@3", "Thuốc@4", "Họp tháng@8", "Tập@8", "Tập@10"]);
    assert.equal(o.find(x => x.title === "Tập").end - o.find(x => x.title === "Tập").start, 3600000);
    // Feb 29 only in leap years; months without the day are skipped
    const y = I.occurrences(ev.filter(e => e.uid === "y"), L(2026, 1, 1), L(2029, 1, 1), 10);
    assert.deepEqual(y.map(x => new Date(x.start).getFullYear()), [2028]);
    const m = I.occurrences(I.parse(cal("UID:x\r\nSUMMARY:Cuối tháng\r\nDTSTART:20260131T090000\r\nRRULE:FREQ=MONTHLY;COUNT=3")), L(2026, 1, 1), L(2027, 1, 1), 10);
    assert.deepEqual(m.map(x => new Date(x.start).getMonth() + 1), [1, 3, 5]);
    const last = I.occurrences(I.parse(cal("UID:x\r\nSUMMARY:T6 cuối\r\nDTSTART:20261127T090000\r\nRRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=2")), L(2026, 11, 1), L(2027, 2, 1), 10);
    assert.deepEqual(last.map(x => new Date(x.start).getDate()), [27, 25]);
});

test("ics: a moved occurrence (RECURRENCE-ID) replaces the original", () => {
    const ev = I.parse(cal(
        "UID:r\r\nSUMMARY:Đứng máy\r\nDTSTART:20261201T090000\r\nRRULE:FREQ=DAILY;COUNT=3",
        "UID:r\r\nRECURRENCE-ID:20261202T090000\r\nSUMMARY:Đứng máy (dời)\r\nDTSTART:20261202T150000"));
    const o = I.occurrences(ev, L(2026, 12, 1), L(2026, 12, 5), 10);
    assert.deepEqual(o.map(x => x.title + "@" + new Date(x.start).getDate() + "/" + new Date(x.start).getHours()),
                     ["Đứng máy@1/9", "Đứng máy (dời)@2/15", "Đứng máy@3/9"]);
});

test("ics: day keys for the month grid (multi-day events mark every day) and a cap on runaway rules", () => {
    const ev = I.parse(cal("UID:s\r\nSUMMARY:Hội thảo\r\nDTSTART:20261203T220000\r\nDTEND:20261205T010000",
                           "UID:f\r\nSUMMARY:Mỗi phút\r\nDTSTART:20261201T000000\r\nRRULE:FREQ=DAILY"));
    const o = I.occurrences(ev, L(2026, 12, 1), L(2026, 12, 8), 1000);
    const days = I.dayKeys(o.filter(x => x.uid === "s"));
    assert.deepEqual(Object.keys(days).sort(), ["2026-12-03", "2026-12-04", "2026-12-05"]);
    assert.equal(o.filter(x => x.uid === "f").length, 7);
    assert.equal(I.occurrences(ev, L(2026, 12, 1), L(2027, 12, 1), 50).length, 50);
    assert.equal(I.dayKey(L(2026, 1, 5, 23, 59)), "2026-01-05");
});

test("ics: an old daily event still reaches today's window (the cap counts only shown occurrences)", () => {
    const ev = I.parse(cal("UID:o\r\nSUMMARY:Cũ\r\nDTSTART:20160101T070000\r\nRRULE:FREQ=DAILY"));
    assert.equal(I.occurrences(ev, L(2026, 12, 1), L(2026, 12, 8), 20).length, 7);
    const c = I.parse(cal("UID:c\r\nSUMMARY:Đếm\r\nDTSTART:20261101T070000\r\nRRULE:FREQ=DAILY;COUNT=35"));
    assert.equal(I.occurrences(c, L(2026, 12, 1), L(2026, 12, 31), 50).length, 5);   // Nov 1 + 34 days = Dec 5
});

test("ics: calendar folders (~ expanded, junk dropped) and the read command (folders only as $@)", () => {
    assert.deepEqual(I.expandDirs(["~/.calendars", "/srv/cal", "", "rel/dir", "~/a/../b", 5], "/home/u"), ["/home/u/.calendars", "/srv/cal"]);
    const a = I.readArgv(["/home/u/.calendars", "/x y"]);
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(3), ["sh", "/home/u/.calendars", "/x y"]);
    assert.match(a[2], /find -L "\$d" -maxdepth \d+ -type f -name '\*\.ics' -size -\d+M/);
    assert.ok(!/\/home\/u/.test(a[2]));
    assert.match(a[2], /-exec awk 1 \{\} \+/);   // (cat would glue a file without a final newline to the next)
    assert.deepEqual(require("../lib/defaults.js").DEFAULTS.calendar.paths, ["~/.calendars", "~/.local/share/calendars", "~/.local/share/evolution/calendar"]);
});

// 5.38: an event added from the calendar → a one-event .ics the reader parses back
test("ics: newEvent writes an event that parse() reads back (timed, all-day, escaped text)", () => {
    const day = new Date(2026, 11, 24);
    let txt = I.newEvent({ title: "Họp; nhóm, A\\B\nx", day: day, from: 620, to: 680, location: "P1" }, "abc-1", Date.UTC(2026, 11, 4, 5, 6, 7));
    assert.match(txt, /^BEGIN:VCALENDAR\r\n/);
    assert.match(txt, /\r\nDTSTAMP:20261204T050607Z\r\n/);
    let ev = I.parse(txt)[0];
    assert.equal(ev.title, "Họp; nhóm, A\\B\nx");
    assert.equal(ev.uid, "abc-1");
    assert.equal(ev.start, new Date(2026, 11, 24, 10, 20).getTime());
    assert.equal(ev.end, new Date(2026, 11, 24, 11, 20).getTime());
    assert.equal(ev.location, "P1");
    ev = I.parse(I.newEvent({ title: "Nghỉ", day: day, from: null }, "u2", 0))[0];
    assert.equal(ev.allDay, true);
    assert.equal(ev.start, day.getTime());
    // no end time: one hour
    ev = I.parse(I.newEvent({ title: "x", day: day, from: 600 }, "u3", 0))[0];
    assert.equal(ev.end - ev.start, 3600000);
    // end before start → one hour too
    ev = I.parse(I.newEvent({ title: "x", day: day, from: 600, to: 500 }, "u4", 0))[0];
    assert.equal(ev.end - ev.start, 3600000);
});
test("ics: writeArgv only writes a safe file name inside an absolute folder", () => {
    const a = I.writeArgv("/home/u/.local/share/calendars/sell", "abc-1", "X");
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(-3), ["/home/u/.local/share/calendars/sell", "abc-1", "X"]);
    assert.equal(I.writeArgv("rel/dir", "a", "X"), null);
    assert.equal(I.writeArgv("/a/../b", "a", "X"), null);
    assert.equal(I.writeArgv("/a", "../x", "X"), null);
});

// N2 (2026-12-14): reminders before an event, with the meeting link of Meet / Zoom / Teams / Jitsi / Webex
test("meetingLink: the first https meeting link in URL, LOCATION or DESCRIPTION; anything else is not one", () => {
    const I = require("../lib/ics.js");
    assert.equal(I.meetingLink({ location: "Phòng 3", description: "Join: https://meet.google.com/abc-defg-hij\\nThanks" }), "https://meet.google.com/abc-defg-hij");
    assert.equal(I.meetingLink({ url: "https://us02web.zoom.us/j/8123456789?pwd=xYz" }), "https://us02web.zoom.us/j/8123456789?pwd=xYz");
    assert.equal(I.meetingLink({ description: "<https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=%7b%7d>" }),
        "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=%7b%7d");
    assert.equal(I.meetingLink({ location: "https://meet.jit.si/MyRoom" }), "https://meet.jit.si/MyRoom");
    assert.equal(I.meetingLink({ description: "http://meet.google.com/abc-defg-hij" }), "", "plain http: no");
    assert.equal(I.meetingLink({ description: "https://evil.example/meet.google.com/abc" }), "", "the host must be the provider's");
    assert.equal(I.meetingLink({ description: "https://meet.google.com.evil.example/x" }), "");
    assert.equal(I.meetingLink({}), "");
});

test("parse keeps DESCRIPTION / URL and the event's meeting link through occurrences", () => {
    const I = require("../lib/ics.js");
    const ev = I.parse("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:m1\nSUMMARY:Họp\nDTSTART:20261215T020000Z\nDTEND:20261215T030000Z\nDESCRIPTION:Link: https://meet.google.com/aaa-bbbb-ccc\nEND:VEVENT\nEND:VCALENDAR\n");
    assert.equal(ev[0].link, "https://meet.google.com/aaa-bbbb-ccc");
    const occ = I.occurrences(ev, Date.UTC(2026, 11, 15), Date.UTC(2026, 11, 16), 10);
    assert.equal(occ[0].link, "https://meet.google.com/aaa-bbbb-ccc");
});

test("reminders: due ones once each (not all-day, not past the start), and when to look next", () => {
    const I = require("../lib/ics.js");
    const M = 60000, now = Date.UTC(2026, 11, 15, 1, 52);
    const occ = [
        { uid: "a", title: "A", start: now + 8 * M, end: now + 60 * M, allDay: false, link: "" },   // inside 10 min → due
        { uid: "b", title: "B", start: now + 30 * M, end: now + 60 * M, allDay: false, link: "" },  // later → next wake at start − 10 min
        { uid: "c", title: "C", start: now - 5 * M, end: now + 60 * M, allDay: false, link: "" },   // already started → never
        { uid: "d", title: "D", start: now + 5 * M, end: now + 1440 * M, allDay: true, link: "" },  // all-day → never
    ];
    const r = I.reminders(occ, now, 10, {});
    assert.deepEqual(r.due.map(o => o.uid), ["a"]);
    assert.equal(r.next, now + 20 * M);
    const fired = {}; fired[I.reminderKey(occ[0])] = true;
    assert.deepEqual(I.reminders(occ, now, 10, fired).due, [], "never twice");
    assert.deepEqual(I.reminders(occ, now, 0, {}), { due: [], next: 0 }, "0 = off");
});

// audit 7 R1#L7: the "reminded" set lived only in memory (a shell restart reminded again) and every event
// without a UID shared one key ("@<start>")
test("reminders: an event without UID has a key of its own; the reminded set survives a restart, pruned", () => {
    const a = { uid: "", title: "A", start: 1000 }, b = { uid: "", title: "B", start: 1000 };
    assert.notEqual(I.reminderKey(a), I.reminderKey(b));
    assert.equal(I.reminderKey({ uid: "x", title: "A", start: 5 }), "x@5");
    const now = 10 * 86400000;
    const fired = {}; fired["x@" + (now + 60000)] = true; fired["old@" + (now - 2 * 86400000)] = true; fired["junk"] = true;
    const text = I.firedSerialize(fired, now);
    assert.deepEqual(I.firedParse(text, now), { ["x@" + (now + 60000)]: true });
    assert.deepEqual(I.firedParse("not json", now), {});
    assert.deepEqual(I.firedParse("[1,2]", now), {});
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services/Events.qml"), "utf8");
    assert.match(src, /Paths\.stateDir \+ "\/reminded\.json"/);
    assert.match(src, /firedSerialize\(/);
});

// audit 8 R5#F4: the reminders read the calendars at start and then every hour, and parsed them all in
// the UI thread each time, changed or not — a big vdirsyncer calendar stalled the shell hourly
test("Events.qml: calendars read again but unchanged are not parsed again", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Events.qml"), "utf8");
    assert.match(s, /onStreamFinished: \{\s*if \(text !== root\.readText\) \{ root\.readText = text; root\.localEvents = Ics\.parse\(text\); \}/);
    // 6.24: a remote calendar fetched again but unchanged is not parsed again either
    assert.match(s, /if \(r\.body && r\.body !== root\.remoteText\[k\]\)/);
});
