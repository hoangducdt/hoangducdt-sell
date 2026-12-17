// 6.147: per-game profiles (docs/6.147-game-profiles.md) — gameProfiles: { "<app id or glob>":
// { gameHud: { enabled, style }, crosshair: { enabled, code }, rgb: { mode, colors, brightness, speed },
// gameMode } }. While a window of that game is open, its parts are laid over the settings at run time
// (services/GameProfiles.qml); nothing is written to the config, so closing the game is the way back.

function _glob(g) { return new RegExp("^" + String(g).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i"); }
function keyOf(win) { return String((win && win.app_id) || ""); }

// the profile key for one app id: the exact key, else the first glob that matches
function _keyFor(id, profiles) {
    if (!id) return "";
    if (Object.prototype.hasOwnProperty.call(profiles, id)) return id;
    for (const k of Object.keys(profiles)) if (/[*?]/.test(k) && _glob(k).test(id)) return k;
    return "";
}

// windows (niri: { app_id, is_focused }) → { key, appId } of the profile in force, or null: the focused
// window's when it has one, else the first open window that has one
function pick(windows, profiles) {
    const p = profiles && typeof profiles === "object" ? profiles : {};
    const list = Array.isArray(windows) ? windows : [];
    const order = list.filter(w => w && w.is_focused).concat(list.filter(w => w && !w.is_focused));
    for (const w of order) {
        const k = _keyFor(keyOf(w), p);
        if (k) return { key: k, appId: keyOf(w) };
    }
    return null;
}

function _pct(v) { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : undefined; }

// a profile with only what is understood (a bad part is dropped, the rest kept)
function clean(p) {
    const out = {};
    if (!p || typeof p !== "object") return out;
    const h = p.gameHud;
    if (h && typeof h === "object") {
        const o = {};
        if (typeof h.enabled === "boolean") o.enabled = h.enabled;
        if (h.style === "panel" || h.style === "strip") o.style = h.style;
        if (Object.keys(o).length) out.gameHud = o;
    }
    const c = p.crosshair;
    if (c && typeof c === "object") {
        const o = {};
        if (typeof c.enabled === "boolean") o.enabled = c.enabled;
        if (typeof c.code === "string" && c.code.trim() && c.code.length <= 200) o.code = c.code.trim();
        if (Object.keys(o).length) out.crosshair = o;
    }
    const r = p.rgb;
    if (r && typeof r === "object" && typeof r.mode === "string" && r.mode) {
        const o = { mode: r.mode, colors: Array.isArray(r.colors) ? r.colors.filter(x => typeof x === "string").slice(0, 8) : [] };
        const b = _pct(r.brightness), s = _pct(r.speed);
        if (b !== undefined) o.brightness = b;
        if (s !== undefined) o.speed = s;
        out.rgb = o;
    }
    if (p.gameMode === true) out.gameMode = true;
    return out;
}

// a config section with a profile's part over it (a new object; none → the section itself)
function over(base, part) { return part ? Object.assign({}, base, part) : base; }

if (typeof module !== "undefined") module.exports = { keyOf, pick, clean, over };
