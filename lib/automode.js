// Light / dark by itself (6.1): `appearance.auto` = { mode: "off" | "schedule" | "sun", light, dark }.
// schedule: light from `light` until `dark` (HH:MM, may run over midnight); sun: light from sunrise
// to sunset at the weather city (its coordinates, `weather.coords`). plan() gives the mode for now
// and the ms to the next switch — one timer to it, no polling (services/AutoMode.qml).

function _hm(s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return -1;
    return +m[1] * 60 + +m[2];
}
const _num = (x) => typeof x === "number" && isFinite(x);

// { lat, lon } rounded to 2 decimals (~1 km), or null when not valid coordinates
function coords(lat, lon) {
    if (!_num(lat) || !_num(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

// Sunrise / sunset of the local day of `date`, in local minutes after midnight (NOAA's general solar
// position formulas, ~1–2 min off at mid latitudes): { rise, set } or { polar: "night" | "day" }.
function sunTimes(date, lat, lon) {
    const rad = Math.PI / 180;
    const day0 = new Date(date.getFullYear(), 0, 1);
    const n = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - day0) / 86400000);   // day of year − 1
    const g = 2 * Math.PI / 365 * n;   // fractional year at noon
    const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
        + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const c = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
    if (c > 1) return { polar: "night" };
    if (c < -1) return { polar: "day" };
    const ha = Math.acos(c) / rad;
    const tz = -date.getTimezoneOffset();
    return { rise: 720 - 4 * (lon + ha) - eqtime + tz, set: 720 - 4 * (lon - ha) - eqtime + tz };
}

const NONE = { mode: null, nextMs: 0 };

// { mode: "light" | "dark" | null, nextMs } for `date`; null mode = nothing to apply (off / bad config)
function plan(date, cfg, where) {
    const mode = cfg?.mode;
    const now = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60 + date.getMilliseconds() / 60000;
    const ms = (min) => Math.max(1000, Math.round(min * 60000));
    if (mode === "schedule") {
        const a = _hm(cfg.light), b = _hm(cfg.dark);
        if (a < 0 || b < 0 || a === b) return NONE;
        const light = a < b ? now >= a && now < b : now >= a || now < b;
        const ahead = (x) => ((x - now) % 1440 + 1440) % 1440 || 1440;
        return { mode: light ? "light" : "dark", nextMs: ms(Math.min(ahead(a), ahead(b))) };
    }
    if (mode === "sun") {
        if (!where || !_num(where.lat) || !_num(where.lon)) return NONE;
        const t = sunTimes(date, where.lat, where.lon);
        if (t.polar) return { mode: t.polar === "day" ? "light" : "dark", nextMs: ms(1440 - now + 1) };
        if (now < t.rise) return { mode: "dark", nextMs: ms(t.rise - now) };
        if (now < t.set) return { mode: "light", nextMs: ms(t.set - now) };
        const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12);
        const u = sunTimes(tomorrow, where.lat, where.lon);
        return { mode: "dark", nextMs: ms((u.polar ? 0 : u.rise) + 1440 - now + (u.polar ? 1 : 0)) };
    }
    return NONE;
}

if (typeof module !== "undefined") module.exports = { sunTimes, plan, coords };
