const MAX = 100, KEY_MAX = 40, TEXT_MAX = 4000;

function clean(list) {
    if (!Array.isArray(list)) return [];
    const out = [], seen = {};
    for (const s of list) {
        if (!s || typeof s !== "object" || typeof s.key !== "string" || typeof s.text !== "string") continue;
        const key = s.key.trim().replace(/\s+/g, "-").slice(0, KEY_MAX), text = s.text.slice(0, TEXT_MAX);
        if (!key || !text || seen[key.toLowerCase()]) continue;
        seen[key.toLowerCase()] = true;
        out.push({ key, label: typeof s.label === "string" ? s.label.trim() : "", text });
        if (out.length >= MAX) break;
    }
    return out;
}

const _DF = (typeof require !== "undefined") ? require("./datefmt.js") : null;

function expand(text, ctx) {
    const c = ctx || {}, now = c.now instanceof Date ? c.now : new Date(), lang = c.lang || "en";
    const F = c.df || _DF;
    return String(text ?? "").replace(/\{\{|\}\}|\{(date|time|datetime|clipboard)(?::([^{}]*))?\}/g, (all, name, pat) => {
        if (all === "{{") return "{";
        if (all === "}}") return "}";
        if (name === "clipboard") return pat === undefined ? String(c.clipboard ?? "") : all;
        if (pat !== undefined) return name === "date" ? F.fmt(now, pat, lang) : all;
        if (name === "date") return F.fmt(now, "dd/MM/yyyy", lang);
        if (name === "time") return F.fmt(now, "HH:mm", lang);
        return F.fmt(now, "dd/MM/yyyy HH:mm", lang);
    });
}

function needsClipboard(text) {
    return /\{clipboard\}/.test(String(text ?? "").replace(/\{\{|\}\}/g, ""));
}

function find(list, key) {
    if (!Array.isArray(list)) return null;
    const k = String(key ?? "").trim().toLowerCase();
    return list.find(s => s && String(s.key).toLowerCase() === k) ?? null;
}

function newKey(list) {
    const used = new Set((Array.isArray(list) ? list : []).map(s => String(s && s.key).toLowerCase()));
    if (!used.has("snip")) return "snip";
    for (let i = 2; ; i++) if (!used.has("snip-" + i)) return "snip-" + i;
}

function preview(text, n) {
    const t = String(text ?? "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).join(" ⏎ ");
    return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

if (typeof module !== "undefined") module.exports = { MAX, KEY_MAX, TEXT_MAX, clean, expand, needsClipboard, find, newKey, preview };
