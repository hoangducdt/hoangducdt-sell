const MODES = ["cast", "shot", "wallpaper", "usb"];
const MONITOR = 1, WINDOW = 2, USB = 4;
const TARGET = "rs.bxt.niri";

function request(text) {
    let r = null;
    try { r = JSON.parse(text); } catch (e) { }
    if (!r || typeof r !== "object" || MODES.indexOf(r.mode) < 0) return null;
    const str = v => (typeof v === "string" ? v : "");
    const sources = (Array.isArray(r.sources) ? r.sources : []).filter(s => s && str(s.key) !== "" && [MONITOR, WINDOW, USB].indexOf(s.kind) >= 0)
        .map(s => ({ key: s.key, kind: s.kind, app: str(s.app), title: str(s.title) }));
    return { mode: r.mode, app: str(r.app), sources: sources, multiple: r.multiple === true, keep: r.keep === true, image: str(r.image), area: r.area === true };
}

function ofKind(ask, kind) { return ask ? ask.sources.filter(s => s.kind === kind) : []; }

function toggle(keys, key, multiple) {
    if (!multiple) return [key];
    return keys.indexOf(key) >= 0 ? keys.filter(k => k !== key) : keys.concat([key]);
}

function first(ask) {
    if (!ask) return [];
    if (ask.mode === "usb") return ask.sources.map(s => s.key);
    if (ask.mode === "shot") return ["all"];
    return ask.sources.length === 1 ? [ask.sources[0].key] : [];
}

function ready(ask, keys) { return ask !== null && (ask.mode === "wallpaper" || keys.length > 0); }

function isTarget(s) { return s.kind === WINDOW && s.app === TARGET; }

function entryOf(id, list) {
    if (!id) return null;
    const low = id.toLowerCase();
    return list.find(e => e.id === id) || list.find(e => e.id.toLowerCase() === low || (e.startupClass || "").toLowerCase() === low) || null;
}

function answer(keys, keep) { return JSON.stringify({ keys: keys, keep: keep === true }); }

if (typeof module !== "undefined") module.exports = { MONITOR, WINDOW, USB, request, ofKind, toggle, first, ready, isTarget, entryOf, answer };
