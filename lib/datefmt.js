// Date formatting with Vietnamese / English / Chinese names (Qt.formatDateTime only knows the system locale).
// Tokens: dddd ddd dd d · EEE ("Thứ 2" / "Chủ nhật") · MMMM MMM MM M · yyyy yy · 'quoted text'.

const NAMES = {
    en: {
        dddd: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
        ddd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        EEE: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        MMMM: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
        MMM: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    },
    vi: {
        dddd: ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"],
        ddd: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"],
        EEE: ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"],
        MMMM: ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"],
        MMM: ["Th1", "Th2", "Th3", "Th4", "Th5", "Th6", "Th7", "Th8", "Th9", "Th10", "Th11", "Th12"]
    },
    zh: {
        dddd: ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"],
        ddd: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
        EEE: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
        MMMM: ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"],
        MMM: ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"]
    }
};

const pad = n => (n < 10 ? "0" : "") + n;

// A length of time in seconds: "m:ss", "h:mm:ss" from an hour (media position, countdowns)
function duration(s) {
    if (!isFinite(s) || s < 0) return "0:00";
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h > 0 ? h + ":" + pad(m) : m) + ":" + pad(x);
}

function fmt(date, pattern, lang) {
    const N = NAMES[lang] || NAMES.en;
    const d = date instanceof Date ? date : new Date(date);
    const p = String(pattern || "");
    let out = "";
    for (let i = 0; i < p.length;) {
        if (p[i] === "'") {
            const j = p.indexOf("'", i + 1);
            out += p.slice(i + 1, j < 0 ? p.length : j);
            i = j < 0 ? p.length : j + 1;
            continue;
        }
        const run = (ch => { let k = i; while (p[k] === ch) k++; return k - i; })(p[i]);
        const c = p[i];
        if (c === "d") out += run >= 4 ? N.dddd[d.getDay()] : run === 3 ? N.ddd[d.getDay()] : run === 2 ? pad(d.getDate()) : String(d.getDate());
        else if (c === "E") out += N.EEE[d.getDay()];
        else if (c === "M") out += run >= 4 ? N.MMMM[d.getMonth()] : run === 3 ? N.MMM[d.getMonth()] : run === 2 ? pad(d.getMonth() + 1) : String(d.getMonth() + 1);
        else if (c === "y") out += run >= 4 ? String(d.getFullYear()) : String(d.getFullYear()).slice(-2);
        else if (c === "h" || c === "H") {
            // h = 12-hour only when the pattern has AP (like Qt); H always 24-hour
            const twelve = c === "h" && /AP|ap/.test(p);
            const hr = twelve ? (d.getHours() + 11) % 12 + 1 : d.getHours();
            out += run >= 2 ? pad(hr) : String(hr);
        }
        else if (c === "m") out += run >= 2 ? pad(d.getMinutes()) : String(d.getMinutes());
        else if (c === "s") out += run >= 2 ? pad(d.getSeconds()) : String(d.getSeconds());
        else if ((c === "A" && p[i + 1] === "P") || (c === "a" && p[i + 1] === "p")) {
            const ap = ({ vi: ["SA", "CH"], zh: ["上午", "下午"] }[lang] || ["AM", "PM"])[d.getHours() < 12 ? 0 : 1];
            out += c === "a" ? ap.toLowerCase() : ap;
            i += 2;
            continue;
        }
        else { out += p.slice(i, i + run); }
        i += run;
    }
    return out;
}

// Bar date styles (label = how 30 Nov 2026, a Monday, looks)
const PRESETS = [
    { id: "en", label: "Mon 30", lang: "en", pattern: "ddd dd" },
    { id: "vi", label: "T2 30", lang: "vi", pattern: "ddd dd" },
    { id: "vi-thu", label: "Thứ 2, 30", lang: "vi", pattern: "EEE, dd" },
    { id: "vi-long", label: "Thứ Hai, 30/11", lang: "vi", pattern: "dddd, dd/MM" },
    { id: "num", label: "30/11", lang: "vi", pattern: "dd/MM" },
    { id: "vi-month", label: "30 Th11", lang: "vi", pattern: "dd MMM" },
    { id: "en-month", label: "Mon, Nov 30", lang: "en", pattern: "ddd, MMM dd" },
    { id: "zh", label: "周一 30", lang: "zh", pattern: "ddd dd" },
    { id: "zh-long", label: "11月30日 周一", lang: "zh", pattern: "M'月'd'日' ddd" },
    { id: "custom", label: "Tự đặt", lang: "", pattern: "" }
];
function preset(id) { return PRESETS.find(p => p.id === id) || PRESETS[0]; }
// The bar date is shown in the UI language, so presets that differ only by language are one style.
function styles() {
    const seen = new Set();
    return PRESETS.filter(p => { const k = p.pattern || p.id; if (seen.has(k)) return false; seen.add(k); return true; });
}
// old ids (vi, zh…) → the style tile with the same pattern
function canonical(id) {
    const p = preset(id);
    return styles().find(s => (s.pattern || s.id) === (p.pattern || p.id)).id;
}

// The day changed (midnight, or after a suspend) from `oldToday` to `newToday`: a calendar that showed
// today's month follows to the new month, and a picked day that was today becomes the new today.
// A month / day the person chose stays. null when it is the same day.
function dayRoll(oldToday, newToday, shown, picked) {
    if (oldToday.toDateString() === newToday.toDateString()) return null;
    const sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
    return {
        shown: sameMonth(shown, oldToday) ? new Date(newToday.getFullYear(), newToday.getMonth(), 1) : shown,
        picked: picked.toDateString() === oldToday.toDateString() ? new Date(newToday.getFullYear(), newToday.getMonth(), newToday.getDate()) : picked
    };
}

// A time typed by a person → minutes after midnight, or null: "10:20", "7", "9h05", "10:20 AM",
// "10:20:PM", "9:05 CH" (SA / CH = Vietnamese AM / PM). With AM/PM the hour is 1–12.
function parseClock(text) {
    const m = /^\s*(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*:?\s*(am|pm|sa|ch)?\s*$/i.exec(String(text || ""));
    if (!m) return null;
    let h = +m[1];
    const mi = m[2] === undefined ? 0 : +m[2], ap = (m[3] || "").toLowerCase();
    if (mi > 59) return null;
    if (ap) {
        if (h < 1 || h > 12) return null;
        h = h % 12 + (ap === "pm" || ap === "ch" ? 12 : 0);
    } else if (h > 23) return null;
    return h * 60 + mi;
}

// 6.5.1 year view: the days of month m (0-11) in Monday-first weeks, 0 for the blanks
function monthDays(y, m) {
    const offset = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < offset; i++) out.push(0);
    for (let d = 1; d <= n; d++) out.push(d);
    while (out.length % 7) out.push(0);
    return out;
}

if (typeof module !== "undefined") module.exports = { monthDays, NAMES, fmt, duration, PRESETS, preset, styles, canonical, dayRoll, parseClock };
