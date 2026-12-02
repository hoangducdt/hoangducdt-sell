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
