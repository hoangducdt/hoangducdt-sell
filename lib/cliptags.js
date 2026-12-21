const TAG_MAX = 24, TAGS_MAX = 8, WIDTH = 100;

function preview(text) {
    const s = String(text).trim().split(/\s+/).filter(w => w !== "").join(" ");
    const chars = Array.from(s);
    return chars.length > WIDTH ? chars.slice(0, WIDTH).join("") + "…" : s;
}
function key(prev) {
    const bytes = unescape(encodeURIComponent(String(prev)));
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
        h ^= bytes.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ("0000000" + h.toString(16)).slice(-8);
}
function keyOfText(text) { return key(preview(text)); }

function cleanTag(t) { return Array.from(String(t).replace(/^#+/, "").toLowerCase()).slice(0, TAG_MAX).join(""); }
function parseTags(input) {
    const out = [];
    for (const w of String(input || "").split(/[\s,]+/)) {
        const t = cleanTag(w);
        if (t !== "" && out.indexOf(t) < 0) out.push(t);
    }
    return out.slice(0, TAGS_MAX);
}
function format(tags) { return (tags || []).map(t => "#" + t).join(" "); }

function query(term) {
    const tags = [], rest = [];
    for (const w of String(term || "").split(/\s+/).filter(x => x !== "")) {
        const t = /^#[^#]/.test(w) ? cleanTag(w) : "";
        if (t !== "") { if (tags.indexOf(t) < 0) tags.push(t); }
        else rest.push(w);
    }
    return { tags, text: rest.join(" ") };
}
function matches(tags, wanted) {
    if (!wanted || wanted.length === 0) return true;
    const have = tags ? Array.prototype.slice.call(tags) : [];
    return wanted.every(w => have.some(t => t.indexOf(w) === 0));
}

function parse(text) {
    let o;
    try { o = JSON.parse(String(text)); } catch (e) { return {}; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    const out = {};
    for (const k of Object.keys(o)) {
        if (!Array.isArray(o[k])) continue;
        const t = parseTags(o[k].filter(x => typeof x === "string").join(" "));
        if (t.length) out[k] = t;
    }
    return out;
}
function serialize(map) { return JSON.stringify(map) + "\n"; }
function set(map, k, tags) {
    const out = Object.assign({}, map);
    if (tags && tags.length) out[k] = tags.slice(); else delete out[k];
    return out;
}
function move(map, from, to) {
    if (!map[from] || from === to) return map;
    const out = set(map, to, map[from]);
    delete out[from];
    return out;
}
function clean(map, liveKeys) {
    const live = {};
    for (const k of liveKeys) live[k] = true;
    const out = {};
    for (const k of Object.keys(map)) if (live[k]) out[k] = map[k];
    return out;
}

if (typeof module !== "undefined") module.exports = { TAG_MAX, TAGS_MAX, preview, key, keyOfText, parseTags, format, query, matches, parse, serialize, set, move, clean };
