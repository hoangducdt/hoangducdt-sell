const MAX_RULES = 50;
function clean(rules) {
    if (!Array.isArray(rules)) return [];
    const out = [];
    for (const r of rules) {
        if (!r || typeof r !== "object" || typeof r.app !== "string" || typeof r.layout !== "string") continue;
        const app = r.app.trim(), layout = r.layout.trim();
        if (app && layout) out.push({ app, layout });
        if (out.length >= MAX_RULES) break;
    }
    return out;
}
function matches(pattern, appId) {
    if (!appId) return false;
    const re = String(pattern).split("*").map(p => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp("^" + re + "$", "i").test(String(appId));
}
function _short(name) { return String(name || "").replace(/\(.*\)/, "").trim().slice(0, 2).toUpperCase(); }
function layoutIndex(names, layout) {
    const l = String(layout || "").trim().toLowerCase(), list = Array.isArray(names) ? names : [];
    const i = list.findIndex(n => String(n).toLowerCase() === l);
    return i >= 0 ? i : list.findIndex(n => _short(n).toLowerCase() === l);
}
function decide(rules, win, names, cur) {
    if (!win || !Array.isArray(names) || names.length < 2) return -1;
    const r = clean(rules).find(x => matches(x.app, win.app_id));
    if (!r) return -1;
    const i = layoutIndex(names, r.layout);
    return i >= 0 && i !== cur ? i : -1;
}

if (typeof module !== "undefined") module.exports = { MAX_RULES, clean, matches, layoutIndex, decide };
