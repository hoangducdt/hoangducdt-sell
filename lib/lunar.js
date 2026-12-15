// The month calendar's extras (6.5): ISO week numbers, the lunar date and holidays.
// Lunar date: the astronomical method used for the Vietnamese / Chinese calendars (new moons and the
// sun's longitude, Jean Meeus' formulas), at the region's time zone — UTC+7 in Vietnam, UTC+8 in
// China (the two differ on some days, e.g. Tết 1985). Valid for roughly 1800–2199.

const TZ = { vn: 7, cn: 8 };

function _int(x) { return Math.floor(x); }

function _jd(dd, mm, yy) {
    const a = _int((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
    let jd = dd + _int((153 * m + 2) / 5) + 365 * y + _int(y / 4) - _int(y / 100) + _int(y / 400) - 32045;
    if (jd < 2299161) jd = dd + _int((153 * m + 2) / 5) + 365 * y + _int(y / 4) - 32083;
    return jd;
}

// the day (JDN) of the k-th new moon after 1900-01-01, at time zone tz
function _newMoon(k, tz) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = Math.PI / 180;
    let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let c1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    c1 = c1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    c1 = c1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    c1 = c1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    c1 = c1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    c1 = c1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    c1 = c1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
        : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return _int(jd1 + c1 - deltat + 0.5 + tz / 24);
}

// the sun's longitude at the start of day jdn, as a sector 0…11 (30° each)
function _sunSector(jdn, tz) {
    const T = (jdn - 2451545.5 - tz / 24) / 36525, T2 = T * T, dr = Math.PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L = L - Math.PI * 2 * _int(L / (Math.PI * 2));
    return _int(L / Math.PI * 6);
}

// the start of the 11th lunar month (the one holding the winter solstice) of year yy
function _month11(yy, tz) {
    const k = _int((_jd(31, 12, yy) - 2415021) / 29.530588853);
    const nm = _newMoon(k, tz);
    return _sunSector(nm, tz) >= 9 ? _newMoon(k - 1, tz) : nm;
}

function _leapOffset(a11, tz) {
    const k = _int((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let i = 1, arc = _sunSector(_newMoon(k + i, tz), tz), last;
    do { last = arc; i++; arc = _sunSector(_newMoon(k + i, tz), tz); } while (arc !== last && i < 14);
    return i - 1;
}

// solar date (month 1…12) → { day, month, year, leap }
function solarToLunar(yy, mm, dd, tz) {
    const dayNumber = _jd(dd, mm, yy);
    const k = _int((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = _newMoon(k + 1, tz);
    if (monthStart > dayNumber) monthStart = _newMoon(k, tz);
    let a11 = _month11(yy, tz), b11 = a11, year;
    if (a11 >= monthStart) { year = yy; a11 = _month11(yy - 1, tz); }
    else { year = yy + 1; b11 = _month11(yy + 1, tz); }
    const day = dayNumber - monthStart + 1;
    const diff = _int((monthStart - a11) / 29);
    let leap = false, month = diff + 11;
    if (b11 - a11 > 365) {
        const lm = _leapOffset(a11, tz);
        if (diff >= lm) { month = diff + 10; if (diff === lm) leap = true; }
    }
    if (month > 12) month -= 12;
    if (month >= 11 && diff < 4) year -= 1;
    return { day, month, year, leap };
}

// ISO 8601 week number (weeks start on Monday; week 1 holds the year's first Thursday)
function isoWeek(yy, mm, dd) {
    const d = new Date(Date.UTC(yy, mm - 1, dd));
    const dow = (d.getUTCDay() + 6) % 7;            // Monday 0
    d.setUTCDate(d.getUTCDate() - dow + 3);         // the Thursday of this week
    const y1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((d - y1) / 86400000 - 3 + ((y1.getUTCDay() + 6) % 7)) / 7);
}

// calendar.region "auto" | "vn" | "cn" | "off" → the one in force
function region(setting, lang) {
    if (setting === "vn" || setting === "cn" || setting === "off") return setting;
    if (setting !== "auto") return "off";
    return lang === "vi" ? "vn" : lang === "zh" ? "cn" : "off";
}

// [kind ("s" solar / "l" lunar), month, day, { vi, en, zh }]
const H = {
    vn: [
        ["s", 1, 1, { vi: "Tết Dương lịch", en: "New Year's Day", zh: "元旦" }],
        ["s", 4, 30, { vi: "Ngày Giải phóng miền Nam", en: "Reunification Day", zh: "南方解放日" }],
        ["s", 5, 1, { vi: "Quốc tế Lao động", en: "Labour Day", zh: "劳动节" }],
        ["s", 9, 2, { vi: "Quốc khánh", en: "National Day", zh: "国庆节" }],
        ["l", 1, 1, { vi: "Tết Nguyên đán", en: "Lunar New Year", zh: "春节" }],
        ["l", 1, 2, { vi: "Mùng 2 Tết", en: "Lunar New Year (2nd day)", zh: "春节（初二）" }],
        ["l", 1, 3, { vi: "Mùng 3 Tết", en: "Lunar New Year (3rd day)", zh: "春节（初三）" }],
        ["l", 1, 15, { vi: "Rằm tháng Giêng", en: "First full moon", zh: "元宵节" }],
        ["l", 3, 10, { vi: "Giỗ Tổ Hùng Vương", en: "Hung Kings' Day", zh: "雄王祭" }],
        ["l", 5, 5, { vi: "Tết Đoan ngọ", en: "Double Fifth Festival", zh: "端午节" }],
        ["l", 7, 15, { vi: "Rằm tháng Bảy", en: "Ghost Festival", zh: "中元节" }],
        ["l", 8, 15, { vi: "Tết Trung thu", en: "Mid-Autumn Festival", zh: "中秋节" }],
        ["l", 12, 23, { vi: "Ông Công ông Táo", en: "Kitchen Gods' Day", zh: "灶君节" }]
    ],
    cn: [
        ["s", 1, 1, { vi: "Tết Dương lịch", en: "New Year's Day", zh: "元旦" }],
        ["s", 5, 1, { vi: "Quốc tế Lao động", en: "Labour Day", zh: "劳动节" }],
        ["s", 10, 1, { vi: "Quốc khánh Trung Quốc", en: "National Day", zh: "国庆节" }],
        ["l", 1, 1, { vi: "Tết Nguyên đán", en: "Spring Festival", zh: "春节" }],
        ["l", 1, 15, { vi: "Tết Nguyên tiêu", en: "Lantern Festival", zh: "元宵节" }],
        ["l", 5, 5, { vi: "Tết Đoan ngọ", en: "Dragon Boat Festival", zh: "端午节" }],
        ["l", 7, 7, { vi: "Thất tịch", en: "Qixi Festival", zh: "七夕" }],
        ["l", 8, 15, { vi: "Tết Trung thu", en: "Mid-Autumn Festival", zh: "中秋节" }],
        ["l", 9, 9, { vi: "Tết Trùng cửu", en: "Double Ninth Festival", zh: "重阳节" }]
    ]
};

// names of the region's holidays on a solar date (a leap month has none)
function holidays(yy, mm, dd, reg, lang) {
    const list = H[reg];
    if (!list) return [];
    const l = solarToLunar(yy, mm, dd, TZ[reg]);
    const pick = n => n[lang] || n.en;
    return list.filter(h => h[0] === "s" ? h[1] === mm && h[2] === dd : !l.leap && h[1] === l.month && h[2] === l.day).map(h => pick(h[3]));
}

// small label under a day: "15", or "1/8" on the first of a lunar month ("*" = leap month)
function lunarLabel(l) {
    return l.day === 1 ? l.day + "/" + l.month + (l.leap ? "*" : "") : String(l.day);
}

if (typeof module !== "undefined") module.exports = { TZ, solarToLunar, isoWeek, region, holidays, lunarLabel };
