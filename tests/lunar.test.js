// 6.5: the month calendar — ISO week numbers, the lunar date (Vietnam UTC+7 / China UTC+8) and holidays.
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lunar.js");

const lun = (y, m, d, tz) => L.solarToLunar(y, m, d, tz ?? 7);

test("solarToLunar: Tết (lunar 1/1) of 2024, 2025, 2026 in Vietnam", () => {
    assert.deepEqual(lun(2024, 2, 10), { day: 1, month: 1, year: 2024, leap: false });
    assert.deepEqual(lun(2025, 1, 29), { day: 1, month: 1, year: 2025, leap: false });
    assert.deepEqual(lun(2026, 2, 17), { day: 1, month: 1, year: 2026, leap: false });
    assert.deepEqual(lun(2026, 2, 16), { day: 29, month: 12, year: 2025, leap: false });
});

test("solarToLunar: Mid-Autumn 2025 (15/8) and the leap 2nd month of 2023", () => {
    assert.deepEqual(lun(2025, 10, 6), { day: 15, month: 8, year: 2025, leap: false });
    assert.deepEqual(lun(2023, 3, 22), { day: 1, month: 2, year: 2023, leap: true });
    assert.deepEqual(lun(2023, 2, 20), { day: 1, month: 2, year: 2023, leap: false });
});

test("solarToLunar: the time zone matters — Vietnam had Tết 1985 on 21 Jan, a month before China (20 Feb)", () => {
    assert.deepEqual(lun(1985, 1, 21, 7), { day: 1, month: 1, year: 1985, leap: false });
    assert.deepEqual(lun(1985, 2, 20, 8), { day: 1, month: 1, year: 1985, leap: false });
    assert.equal(lun(1985, 1, 21, 8).month, 12);
});

test("isoWeek: Monday-first weeks, week 1 holds the first Thursday", () => {
    assert.equal(L.isoWeek(2026, 1, 1), 1);      // Thursday
    assert.equal(L.isoWeek(2026, 12, 28), 53);   // Monday of 2026's week 53
    assert.equal(L.isoWeek(2027, 1, 1), 53);     // Friday: still 2026's last week
    assert.equal(L.isoWeek(2027, 1, 4), 1);
    assert.equal(L.isoWeek(2024, 12, 30), 1);    // Monday: 2025's week 1
});

test("region: auto follows the language (vi → vn, zh → cn, else off); a bad value → off", () => {
    assert.equal(L.region("auto", "vi"), "vn");
    assert.equal(L.region("auto", "zh"), "cn");
    assert.equal(L.region("auto", "en"), "off");
    assert.equal(L.region("cn", "vi"), "cn");
    assert.equal(L.region("xx", "vi"), "off");
    assert.equal(L.TZ.vn, 7);
    assert.equal(L.TZ.cn, 8);
});

test("holidays: solar and lunar days of the region, named in the UI language", () => {
    assert.deepEqual(L.holidays(2026, 9, 2, "vn", "vi"), ["Quốc khánh"]);
    assert.deepEqual(L.holidays(2026, 2, 17, "vn", "en"), ["Lunar New Year"]);
    assert.deepEqual(L.holidays(2026, 4, 26, "vn", "vi"), ["Giỗ Tổ Hùng Vương"]);   // 10/3 lunar
    assert.deepEqual(L.holidays(2025, 10, 6, "cn", "zh"), ["中秋节"]);
    assert.deepEqual(L.holidays(2026, 10, 1, "cn", "zh"), ["国庆节"]);
    assert.deepEqual(L.holidays(2026, 9, 2, "off", "vi"), []);
    assert.deepEqual(L.holidays(2026, 6, 3, "vn", "vi"), []);
});

test("lunarLabel: the first of a lunar month shows d/m (leap marked), other days the day", () => {
    assert.equal(L.lunarLabel({ day: 1, month: 2, year: 2023, leap: true }), "1/2*");
    assert.equal(L.lunarLabel({ day: 1, month: 8, year: 2025, leap: false }), "1/8");
    assert.equal(L.lunarLabel({ day: 15, month: 8, year: 2025, leap: false }), "15");
});
