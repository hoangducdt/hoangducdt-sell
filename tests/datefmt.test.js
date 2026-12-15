const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/datefmt.js");

const mon = new Date(2026, 10, 30, 9, 5);   // Monday 30 Nov 2026
const sun = new Date(2026, 11, 6);          // Sunday 6 Dec 2026

test("fmt: English and Vietnamese weekday/month tokens", () => {
    assert.equal(D.fmt(mon, "ddd dd", "en"), "Mon 30");
    assert.equal(D.fmt(mon, "ddd dd", "vi"), "T2 30");
    assert.equal(D.fmt(sun, "ddd d", "vi"), "CN 6");
    assert.equal(D.fmt(mon, "EEE, dd", "vi"), "Thứ 2, 30");
    assert.equal(D.fmt(sun, "EEE, dd", "vi"), "Chủ nhật, 06");
    assert.equal(D.fmt(mon, "dddd, dd/MM", "vi"), "Thứ Hai, 30/11");
    assert.equal(D.fmt(mon, "dddd", "en"), "Monday");
    assert.equal(D.fmt(mon, "dd MMM", "vi"), "30 Th11");
    assert.equal(D.fmt(mon, "MMM dd", "en"), "Nov 30");
    assert.equal(D.fmt(mon, "MMMM yyyy", "vi"), "Tháng 11 2026");
    assert.equal(D.fmt(mon, "d/M/yy", "en"), "30/11/26");
});

test("fmt keeps quoted text and unknown characters", () => {
    assert.equal(D.fmt(mon, "'Ngày' dd", "vi"), "Ngày 30");
    assert.equal(D.fmt(mon, "dd·MM", "en"), "30·11");
});

test("presets render their own label", () => {
    for (const p of D.PRESETS.filter(p => p.pattern))
        assert.equal(D.fmt(mon, p.pattern, p.lang), p.label, p.id);
    assert.ok(D.preset("nope").id === D.PRESETS[0].id);
});

test("review: time tokens in custom formats", () => {
    const d = new Date(2026, 10, 30, 15, 7, 9);
    assert.equal(D.fmt(d, "hh:mm:ss", "vi"), "15:07:09");
    assert.equal(D.fmt(d, "h:mm AP", "en"), "3:07 PM");
    assert.equal(D.fmt(d, "ddd dd, HH:mm", "vi"), "T2 30, 15:07");
});

test("zh names and zh presets", () => {
    const D = require("../lib/datefmt.js");
    const d = new Date(2026, 10, 30); // Monday
    assert.equal(D.fmt(d, "dddd", "zh"), "星期一");
    assert.equal(D.fmt(d, "ddd dd", "zh"), "周一 30");
    assert.equal(D.fmt(d, "MMMM", "zh"), "十一月");
    assert.equal(D.fmt(d, "M'月'd'日' ddd", "zh"), "11月30日 周一");
    for (const k of ["dddd", "ddd", "EEE", "MMMM", "MMM"]) assert.equal(D.NAMES.zh[k].length, D.NAMES.en[k].length);
    assert.ok(D.PRESETS.some(p => p.lang === "zh"));
    for (const p of D.PRESETS.filter(p => p.pattern)) assert.equal(D.fmt(d, p.pattern, p.lang), p.label, p.id);
});

test("styles: one tile per pattern (language comes from the UI); canonical maps old ids", () => {
    const D = require("../lib/datefmt.js");
    const st = D.styles();
    const pats = st.filter(s => s.pattern).map(s => s.pattern);
    assert.equal(new Set(pats).size, pats.length);
    assert.equal(st[st.length - 1].id, "custom");
    assert.equal(D.canonical("vi"), "en");        // same pattern "ddd dd"
    assert.equal(D.canonical("zh"), "en");
    assert.equal(D.canonical("vi-long"), "vi-long");
    assert.equal(D.canonical("custom"), "custom");
    assert.equal(D.canonical("nope"), "en");
    for (const s of st) assert.equal(D.canonical(s.id), s.id);
});

test("AP follows the language (SA/CH, AM/PM, 上午/下午)", () => {
    const D = require("../lib/datefmt.js");
    const pm = new Date(2026, 0, 5, 15, 7), am = new Date(2026, 0, 5, 9, 7);
    assert.equal(D.fmt(pm, "h:mm AP", "vi"), "3:07 CH");
    assert.equal(D.fmt(am, "h:mm AP", "vi"), "9:07 SA");
    assert.equal(D.fmt(pm, "h:mm AP", "zh"), "3:07 下午");
    assert.equal(D.fmt(pm, "h:mm ap", "en"), "3:07 pm");
});

// 5.38: the calendar follows the day over midnight (it kept showing yesterday as "today")
test("datefmt: dayRoll moves the shown month and picked day along with today, not a day the person chose", () => {
    const d = (y, m, day) => new Date(y, m, day);
    // 31 Dec → 1 Jan: the month shown (December, today's) becomes January; picked (= today) follows
    let r = D.dayRoll(d(2026, 11, 31), d(2027, 0, 1), d(2026, 11, 1), d(2026, 11, 31));
    assert.equal(r.shown.getFullYear(), 2027); assert.equal(r.shown.getMonth(), 0);
    assert.equal(r.picked.toDateString(), d(2027, 0, 1).toDateString());
    // the person browsed to March and picked the 10th: both stay
    r = D.dayRoll(d(2026, 11, 31), d(2027, 0, 1), d(2027, 2, 1), d(2026, 11, 10));
    assert.equal(r.shown.getMonth(), 2);
    assert.equal(r.picked.toDateString(), d(2026, 11, 10).toDateString());
    // same day: nothing changes (null)
    assert.equal(D.dayRoll(d(2026, 11, 4), d(2026, 11, 4), d(2026, 11, 1), d(2026, 11, 4)), null);
});

// 5.38 / 5.30: a time typed by a person → minutes after midnight
test("datefmt: parseClock reads 24 h, AM/PM, SA/CH and 10h20", () => {
    assert.equal(D.parseClock("10:20"), 620);
    assert.equal(D.parseClock("10:20 AM"), 620);
    assert.equal(D.parseClock("10:20:PM"), 1340);
    assert.equal(D.parseClock("12:05 am"), 5);
    assert.equal(D.parseClock("12:05 PM"), 725);
    assert.equal(D.parseClock("9:05 CH"), 1265);
    assert.equal(D.parseClock("9h05 sa"), 545);
    assert.equal(D.parseClock("7"), 420);
    assert.equal(D.parseClock("23:59"), 1439);
    for (const bad of ["", "24:00", "10:60", "13:00 PM", "0:10 AM", "abc", "10:2"]) assert.equal(D.parseClock(bad), null, bad);
});

// audit 6 R1#L7: one "m:ss" / "h:mm:ss" formatter for the media cards and the countdown (three copies before)
test("duration: m:ss, h:mm:ss past an hour, 0:00 for nonsense", () => {
    const D = require("../lib/datefmt.js");
    assert.equal(D.duration(0), "0:00");
    assert.equal(D.duration(65.9), "1:05");
    assert.equal(D.duration(3600 + 125), "1:02:05");
    assert.equal(D.duration(-3), "0:00");
    assert.equal(D.duration(NaN), "0:00");
    assert.equal(D.duration(Infinity), "0:00");
});

test("monthDays (6.5.1): a month's days in Monday-first weeks, 0 for the blanks", () => {
    const D = require("../lib/datefmt.js");
    const dec = D.monthDays(2026, 11);   // 1 Dec 2026 is a Tuesday
    assert.equal(dec.length % 7, 0);
    assert.deepEqual(dec.slice(0, 8), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(dec.filter(d => d > 0).length, 31);
    const feb = D.monthDays(2027, 1);    // 1 Feb 2027 is a Monday, 28 days: exactly 4 weeks
    assert.equal(feb.length, 28);
    assert.equal(feb[0], 1);
});
