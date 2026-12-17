// open-meteo helpers: WMO weather codes → Material Symbols icon + Vietnamese label.

function describe(code, day) {
    const c = Number(code);
    if (c === 0) return { icon: day ? "clear_day" : "clear_night", label: "Trời quang" };
    if (c === 1 || c === 2) return { icon: day ? "partly_cloudy_day" : "partly_cloudy_night", label: c === 1 ? "Ít mây" : "Có mây" };
    if (c === 3) return { icon: "cloud", label: "Nhiều mây" };
    if (c === 45 || c === 48) return { icon: "foggy", label: "Sương mù" };
    if (c >= 51 && c <= 57) return { icon: "rainy", label: "Mưa phùn" };
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { icon: "rainy", label: "Mưa" };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { icon: "weather_snowy", label: "Tuyết" };
    if (c >= 95 && c <= 99) return { icon: "thunderstorm", label: "Dông" };
    return { icon: "cloud", label: "—" };
}

function _at(a, i) { return Array.isArray(a) && a[i] !== undefined ? a[i] : null; }
function _r1(v) { return typeof v === "number" && isFinite(v) ? Math.round(v * 10) / 10 : null; }
function _r0(v) { return typeof v === "number" && isFinite(v) ? Math.round(v) : null; }
function _hm(t) { return typeof t === "string" && t.length >= 16 ? t.slice(11, 16) : null; }

// 6.75.1: UV index bands (WHO): Thấp · Trung bình · Cao · Rất cao · Cực cao
const UV_LEVELS = ["Thấp", "Trung bình", "Cao", "Rất cao", "Cực cao"];
function uvLevel(v) {
    if (typeof v !== "number" || !isFinite(v)) return null;
    const i = v < 3 ? 0 : v < 6 ? 1 : v < 8 ? 2 : v < 11 ? 3 : 4;
    return { index: i, label: UV_LEVELS[i] };
}

function parseForecast(j) {
    if (!j || !j.current || !j.daily) return null;
    const cur = j.current, d = j.daily;
    const desc = describe(cur.weather_code, cur.is_day !== 0);
    const days = (d.time || []).map((t, i) => {
        const x = describe(d.weather_code[i], true);
        return { date: t, icon: x.icon, label: x.label, max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]),
                 // 6.75.1: UV max, rain chance / sum, sunrise / sunset ("HH:mm"); null when the answer lacks them
                 uv: _r1(_at(d.uv_index_max, i)), rain: _at(d.precipitation_probability_max, i), rainSum: _r1(_at(d.precipitation_sum, i)),
                 sunrise: _hm(_at(d.sunrise, i)), sunset: _hm(_at(d.sunset, i)),
                 // 6.75.2: what the warnings are worked out from
                 code: Number(d.weather_code[i]), feelsMax: _r0(_at(d.apparent_temperature_max, i)), feelsMin: _r0(_at(d.apparent_temperature_min, i)),
                 gust: _r0(_at(d.wind_gusts_10m_max, i)), snow: _r1(_at(d.snowfall_sum, i)) };
    });
    // Hourly points every 3 h starting at the current hour (dashboard orbit), 8 of them.
    const hours = [];
    const strip = [];
    let stripNow = 0;
    let rain = null;
    const h = j.hourly;
    if (h && Array.isArray(h.time)) {
        const nowHour = String(cur.time || "").slice(0, 13);
        let start = h.time.findIndex(t => String(t).slice(0, 13) === nowHour);
        if (start < 0) start = 0;
        if (h.precipitation_probability) rain = h.precipitation_probability[start];
        for (let k = 0; k < 8; k++) {
            const i = start + k * 3;
            if (i >= h.time.length) break;
            const x = describe(h.weather_code[i], !h.is_day || h.is_day[i] !== 0);
            hours.push({ time: String(h.time[i]).slice(11, 16), temp: Math.round(h.temperature_2m[i] * 10) / 10, icon: x.icon, label: x.label, now: k === 0 });
        }
        // Satellite strip: one slot before now, then every 3 h for ~3 days;
        // the first slot of each new day carries "dd/MM" so the strip reads across days.
        const first = start >= 3 ? start - 3 : start;
        stripNow = start >= 3 ? 1 : 0;
        for (let i = first; i < h.time.length && strip.length < 24; i += 3) {
            const x = describe(h.weather_code[i], !h.is_day || h.is_day[i] !== 0);
            const t = String(h.time[i]);
            const hh = t.slice(11, 16);
            // first slot of a new day carries its date (slots needn't land on 00:00)
            const prev = strip.length ? strip[strip.length - 1].date : t.slice(0, 10);
            strip.push({ time: hh, temp: Math.round(h.temperature_2m[i]), icon: x.icon, label: x.label, now: i === start,
                         date: t.slice(0, 10), day: t.slice(0, 10) !== prev ? t.slice(8, 10) + "/" + t.slice(5, 7) : "" });
        }
    }
    return {
        temp: Math.round(cur.temperature_2m), humidity: cur.relative_humidity_2m, wind: cur.wind_speed_10m,
        feels: cur.apparent_temperature !== undefined ? Math.round(cur.apparent_temperature) : null,
        rain: rain, icon: desc.icon, label: desc.label, days, hours, strip, stripNow, uv: _r1(cur.uv_index)
    };
}

// 6.75.3: more cities (weather.cities) — names from a list or "a, b; c", without the main one
const MAX_CITIES = 6;
function parseCities(v, main) {
    const raw = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[,;\n]/);
    const seen = new Set([String(main || "").trim().toLowerCase()]), out = [];
    for (const x of raw) {
        const n = String(x == null ? "" : x).trim();
        if (!n || seen.has(n.toLowerCase())) continue;
        seen.add(n.toLowerCase());
        out.push(n);
        if (out.length >= MAX_CITIES) break;
    }
    return out;
}
// a city's card: now + today's high / low
function parseBrief(j) {
    const c = j && j.current;
    if (!c || typeof c.temperature_2m !== "number") return null;
    const x = describe(c.weather_code, c.is_day !== 0), d = j.daily || {};
    return { temp: Math.round(c.temperature_2m), icon: x.icon, label: x.label, max: _r0(_at(d.temperature_2m_max, 0)), min: _r0(_at(d.temperature_2m_min, 0)) };
}

// 6.75.2: warnings worked out from the forecast for today and tomorrow (Open-Meteo has no official
// warnings worldwide). Thresholds in °C, km/h, mm, cm; level 1 = take care, 2 = dangerous; per kind
// and day only the worse band. → [{ id: "<kind>:<date>", kind, level, day, date, icon, label }]
const ALERTS = [
    { kind: "heat", icon: "thermometer_gain", test: d => _lvl(d.feelsMax, 35, 39), labels: ["Nắng nóng", "Nắng nóng gay gắt"] },
    { kind: "cold", icon: "ac_unit", test: d => _lvlBelow(d.feelsMin, 0, -10), labels: ["Băng giá", "Rét đậm"] },
    { kind: "uv", icon: "wb_sunny", test: d => _lvl(d.uv, 8, 11), labels: ["UV rất cao", "UV cực cao"] },
    { kind: "rain", icon: "rainy", test: d => _lvl(d.rainSum, 20, 50), labels: ["Mưa to", "Mưa rất to"] },
    { kind: "storm", icon: "thunderstorm", test: d => d.code >= 95 && d.code <= 99 ? (d.code === 95 ? 1 : 2) : 0, labels: ["Dông", "Dông kèm mưa đá"] },
    { kind: "wind", icon: "air", test: d => _lvl(d.gust, 50, 75), labels: ["Gió mạnh", "Gió rất mạnh"] },
    { kind: "snow", icon: "weather_snowy", test: d => _lvl(d.snow, 5, 20), labels: ["Tuyết rơi dày", "Bão tuyết"] }
];
function _lvl(v, a, b) { return typeof v !== "number" ? 0 : v >= b ? 2 : v >= a ? 1 : 0; }
function _lvlBelow(v, a, b) { return typeof v !== "number" ? 0 : v <= b ? 2 : v <= a ? 1 : 0; }
function alerts(f, unit) {
    const out = [];
    const days = (f && f.days) || [];
    const c = t => typeof t === "number" && unit === "f" ? (t - 32) * 5 / 9 : t;
    for (let i = 0; i < Math.min(2, days.length); i++) {
        const d = Object.assign({}, days[i], { feelsMax: c(days[i].feelsMax), feelsMin: c(days[i].feelsMin) });
        for (const a of ALERTS) {
            const level = a.test(d);
            if (level) out.push({ id: a.kind + ":" + d.date, kind: a.kind, level, day: i, date: d.date, icon: a.icon, label: a.labels[level - 1] });
        }
    }
    return out;
}
// the warnings not told yet (seen: id → level told); a worse level is told again
function newAlerts(list, seen) {
    const s = Object.assign({}, seen || {});
    const fresh = (list || []).filter(a => !(s[a.id] >= a.level));
    for (const a of fresh) s[a.id] = a.level;
    return { fresh, seen: s };
}

// what is kept on disk (the shell restarted the same day must not tell them again): only today's and
// later warnings, with a numeric level
function pruneSeen(seen, today) {
    const out = {};
    for (const k of Object.keys(seen || {})) {
        const m = /^[a-z]+:(\d{4}-\d{2}-\d{2})$/.exec(k);
        if (m && m[1] >= today && typeof seen[k] === "number") out[k] = seen[k];
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { describe, parseForecast, uvLevel, UV_LEVELS, ALERTS, alerts, newAlerts, pruneSeen, MAX_CITIES, parseCities, parseBrief };
