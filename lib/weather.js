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

function parseForecast(j) {
    if (!j || !j.current || !j.daily) return null;
    const cur = j.current, d = j.daily;
    const desc = describe(cur.weather_code, cur.is_day !== 0);
    const days = (d.time || []).map((t, i) => {
        const x = describe(d.weather_code[i], true);
        return { date: t, icon: x.icon, label: x.label, max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]) };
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
        rain: rain, icon: desc.icon, label: desc.label, days, hours, strip, stripNow
    };
}

if (typeof module !== "undefined") module.exports = { describe, parseForecast };
