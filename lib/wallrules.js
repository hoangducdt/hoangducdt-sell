// 6.99: wallpaper rules (wallpaper.rules, services/Wallpaper.qml): each rule has conditions — the time,
// the sun (day / night / dawn / dusk), the weather, the power / battery, the screens plugged in —
// joined by ALL or ANY, and a playlist (wallpapers and folders). The first rule that holds picks the
// wallpaper; "rotate" then cycles inside its playlist. No rule holds → the wallpaper set by hand.
// Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 20, MAX_CONDS = 8, MAX_WALLS = 200;
const KINDS = ["time", "sun", "weather", "power", "battery", "screens", "output"];
const SUN = ["day", "night", "dawn", "dusk"];
const WEATHER = ["clear", "cloudy", "fog", "rain", "snow", "storm"];
const TWILIGHT = 45;   // minutes either side of sunrise / sunset that count as dawn / dusk

function _hm(s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "").trim());
    if (!m) return null;
    const h = Number(m[1]), mm = Number(m[2]);
    return h < 24 && mm < 60 ? h * 60 + mm : null;
}
function _pad(n) { return (n < 10 ? "0" : "") + n; }
function _fmt(min) { return _pad(Math.floor(min / 60)) + ":" + _pad(min % 60); }
function _inRange(t, a, b) { return a <= b ? t >= a && t < b : t >= a || t < b; }

// the forecast's icon (lib/weather.js describe) → one of WEATHER
function weatherKind(icon) {
    const s = String(icon || "");
    if (!s) return "";
    if (s.startsWith("clear")) return "clear";
    if (s.startsWith("partly_cloudy") || s === "cloud") return "cloudy";
    if (s === "foggy") return "fog";
    if (s === "rainy") return "rain";
    if (s === "weather_snowy") return "snow";
    if (s === "thunderstorm") return "storm";
    return "";
}

// ctx: { now: Date, sun: { rise, set } (local minutes) | { polar } | null, weather, onBattery, battery 0–1,
//        outputs: ["<name make model>"] }
function condOk(c, ctx) {
    if (!c || !ctx) return false;
    const now = ctx.now instanceof Date ? ctx.now : new Date();
    const t = now.getHours() * 60 + now.getMinutes();
    switch (c.kind) {
    case "time": {
        const a = _hm(c.from), b = _hm(c.to);
        return a !== null && b !== null && a !== b && _inRange(t, a, b);
    }
    case "sun": {
        const s = ctx.sun;
        if (!s) return false;
        if (s.polar) return c.is === s.polar;
        if (typeof s.rise !== "number" || typeof s.set !== "number") return false;
        if (c.is === "dawn") return Math.abs(t - s.rise) <= TWILIGHT;
        if (c.is === "dusk") return Math.abs(t - s.set) <= TWILIGHT;
        const day = t >= s.rise && t < s.set;
        return c.is === "day" ? day : c.is === "night" ? !day : false;
    }
    case "weather": return !!ctx.weather && ctx.weather === c.is;
    case "power": return c.is === "battery" ? !!ctx.onBattery : c.is === "ac" ? !ctx.onBattery : false;
    case "battery": return !!ctx.onBattery && typeof ctx.battery === "number" && ctx.battery * 100 < Number(c.below);
    case "screens": return (ctx.outputs || []).length >= Number(c.min);
    case "output": {
        const h = String(c.has || "").trim().toLowerCase();
        return !!h && (ctx.outputs || []).some(o => String(o).toLowerCase().indexOf(h) >= 0);
    }
    }
    return false;
}

function ruleOk(r, ctx) {
    if (!r || !Array.isArray(r.conds) || !r.conds.length) return false;
    return r.match === "any" ? r.conds.some(c => condOk(c, ctx)) : r.conds.every(c => condOk(c, ctx));
}

function active(rules, ctx) {
    if (!Array.isArray(rules)) return -1;
    for (let i = 0; i < rules.length; i++) {
        const r = rules[i];
        if (r && !r.off && Array.isArray(r.walls) && r.walls.length && ruleOk(r, ctx)) return i;
    }
    return -1;
}

// the rule's wallpapers that are in the library: a file as is, a folder as every file under it
function pool(walls, files) {
    const out = [], seen = {};
    const add = f => { if (!seen[f]) { seen[f] = true; out.push(f); } };
    for (const w of walls || []) {
        if (typeof w !== "string" || !w) continue;
        if ((files || []).indexOf(w) >= 0) { add(w); continue; }
        const dir = w.replace(/\/+$/, "") + "/";
        for (const f of files || []) if (f.startsWith(dir)) add(f);
    }
    return out;
}

function _cond(c) {
    if (!c || KINDS.indexOf(c.kind) < 0) return null;
    switch (c.kind) {
    case "time": {
        const a = _hm(c.from), b = _hm(c.to);
        return a === null || b === null ? null : { kind: "time", from: _fmt(a), to: _fmt(b) };
    }
    case "sun": return SUN.indexOf(c.is) >= 0 ? { kind: "sun", is: c.is } : null;
    case "weather": return WEATHER.indexOf(c.is) >= 0 ? { kind: "weather", is: c.is } : null;
    case "power": return c.is === "battery" || c.is === "ac" ? { kind: "power", is: c.is } : null;
    case "battery": {
        const v = Math.round(Number(c.below));
        return isFinite(v) ? { kind: "battery", below: Math.max(1, Math.min(100, v)) } : null;
    }
    case "screens": {
        const v = Math.round(Number(c.min));
        return isFinite(v) ? { kind: "screens", min: Math.max(1, Math.min(8, v)) } : null;
    }
    case "output": {
        const h = typeof c.has === "string" ? c.has.trim().slice(0, 80) : "";
        return { kind: "output", has: h };
    }
    }
    return null;
}

function normalize(list) {
    const out = [];
    for (const r of Array.isArray(list) ? list : []) {
        if (!r || typeof r !== "object" || Array.isArray(r)) continue;
        const walls = [];
        for (const w of Array.isArray(r.walls) ? r.walls : [])
            if (typeof w === "string" && w.startsWith("/") && walls.indexOf(w) < 0 && walls.length < MAX_WALLS) walls.push(w);
        const conds = (Array.isArray(r.conds) ? r.conds : []).map(_cond).filter(c => c).slice(0, MAX_CONDS);
        const o = { name: typeof r.name === "string" ? r.name.trim().slice(0, 60) : "", match: String(r.match).toLowerCase() === "any" ? "any" : "all", conds, walls };
        if (r.off === true) o.off = true;
        out.push(o);
        if (out.length >= MAX) break;
    }
    return out;
}

// "theo giờ trong ngày": morning / afternoon / evening / night, the walls left for the user to fill
function dayParts() {
    return [
        { name: "Buổi sáng", match: "all", conds: [{ kind: "time", from: "05:00", to: "11:00" }], walls: [] },
        { name: "Buổi chiều", match: "all", conds: [{ kind: "time", from: "11:00", to: "17:00" }], walls: [] },
        { name: "Buổi tối", match: "all", conds: [{ kind: "time", from: "17:00", to: "21:00" }], walls: [] },
        { name: "Ban đêm", match: "all", conds: [{ kind: "time", from: "21:00", to: "05:00" }], walls: [] }
    ];
}

if (typeof module !== "undefined")
    module.exports = { MAX, MAX_CONDS, KINDS, SUN, WEATHER, weatherKind, condOk, ruleOk, active, pool, normalize, dayParts };
