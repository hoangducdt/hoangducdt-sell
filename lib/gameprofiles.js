function _glob(g) { return new RegExp("^" + String(g).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i"); }
function keyOf(win) { return String((win && win.app_id) || ""); }

function _keyFor(id, profiles) {
    if (!id) return "";
    if (Object.prototype.hasOwnProperty.call(profiles, id)) return id;
    for (const k of Object.keys(profiles)) if (/[*?]/.test(k) && _glob(k).test(id)) return k;
    return "";
}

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

function over(base, part) { return part ? Object.assign({}, base, part) : base; }

if (typeof module !== "undefined") module.exports = { keyOf, pick, clean, over };
