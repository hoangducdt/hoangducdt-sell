const ENCODINGS = ["UTF-8", "UTF-16LE", "UTF-16BE", "WINDOWS-1258", "TCVN", "VISCII", "WINDOWS-1250", "WINDOWS-1251", "WINDOWS-1252", "WINDOWS-1254", "ISO-8859-1", "KOI8-R", "MACINTOSH", "GB18030", "BIG5", "SHIFT_JIS", "EUC-JP", "EUC-KR"];
const EXITS = { 3: "changed", 4: "binary", 5: "large", 6: "denied", 7: "folder", 8: "letters" };
const VERSION = 1;

function trouble(code) { return code === 0 ? "" : EXITS[code] || "failed"; }
function parseOpen(out) {
    const s = String(out ?? ""), n = s.indexOf("\n");
    const f = s.slice(0, Math.max(0, n)).split("\t");
    if (n < 0 || f.length !== 4 || ENCODINGS.indexOf(f[0]) < 0) return null;
    return { enc: f[0], bom: f[1] === "1", stamp: f[2], writable: f[3] === "1", text: s.slice(n + 1) };
}
function hexRows(out, row) {
    const list = String(out ?? "").split("\n"), size = parseInt(list[0], 10);
    if (!Number.isFinite(size)) return null;
    const rows = list.slice(1).filter(x => x).map((x, i) => { const at = x.indexOf("  >"); return { at: ((row + i) * 16).toString(16).padStart(8, "0"), hex: _trimmed(x.slice(1, at < 0 ? undefined : at)), text: at < 0 ? "" : x.slice(at + 3, -1) }; });
    return { size, rows };
}
function _trimmed(s) { return s.replace(/\s+$/, ""); }
const OPTIONS = { wrap: false, hidden: false, symbols: false, map: false, suggest: true, zoom: 0 };
function options(o) {
    const out = {};
    for (const k in OPTIONS) out[k] = o && typeof o[k] === typeof OPTIONS[k] ? o[k] : OPTIONS[k];
    out.zoom = Math.max(-6, Math.min(24, Math.round(out.zoom) || 0));
    return out;
}
function macro(list) { return (Array.isArray(list) ? list : []).filter(s => Array.isArray(s) && typeof s[0] === "string").slice(0, 5000); }
function nameOf(path) { return String(path ?? "").split("/").pop(); }
function dirOf(path) { return String(path ?? "").replace(/\/[^/]*$/, "") || "/"; }
function eolName(eol) { return eol === "\r\n" ? "CRLF" : eol === "\r" ? "CR" : "LF"; }
function encName(enc, bom) { return enc + (bom && enc === "UTF-8" ? " BOM" : ""); }
function freshId(used, seed) {
    let n = Math.max(1, Math.floor(seed));
    while (used.indexOf("t" + n.toString(36)) >= 0) n++;
    return "t" + n.toString(36);
}
function freshNumber(used) { let n = 1; while (used.indexOf(n) >= 0) n++; return n; }
function sizeName(n) { return n < 1000 ? n + " B" : n < 1e6 ? (n / 1e3).toFixed(1) + " kB" : (n / 1e6).toFixed(1) + " MB"; }

function _spot(p) { return p && Number.isFinite(p.l) && Number.isFinite(p.c) ? { l: p.l, c: p.c } : { l: 0, c: 0 }; }
function _view(v) {
    const list = Array.isArray(v && v.carets) ? v.carets.slice(-1) : [];
    return { carets: list.map(k => ({ h: _spot(k && k.h), a: _spot(k && k.a), x: -1 })), top: Number.isFinite(v && v.top) ? Math.max(0, v.top) : 0 };
}
function writeSession(docs, current, split, more) {
    return JSON.stringify({ version: VERSION, current, right: more && Number.isInteger(more.right) ? more.right : -1, pane: more && more.pane === 1 ? 1 : 0, split, options: options(more && more.options), macro: macro(more && more.macro), tabs: docs.map(d => ({ id: d.id, file: d.file, number: d.number, enc: d.enc, bom: d.bom, stamp: d.stamp, lang: d.lang || "",
        marks: d.marks, views: d.views.map(_view) })) });
}
function readStart(out) {
    const s = String(out ?? ""), n = Math.max(0, s.indexOf("\n"));
    const names = s.slice(0, n).split(" ").filter(x => /^t[a-z0-9]{1,31}$/.test(x)).sort(), session = readSession(s.slice(n + 1));
    const was = session.tabs[session.current], beside = session.tabs[session.right], tabs = session.tabs.filter(t => t.file || names.indexOf(t.id) >= 0);
    const used = tabs.filter(t => !t.file).map(t => t.number);
    for (const id of names) {
        if (tabs.some(t => t.id === id)) continue;
        const number = freshNumber(used);
        used.push(number);
        tabs.push({ id, file: "", number, enc: "UTF-8", bom: false, stamp: "none", lang: "", marks: [], views: [_view(null), _view(null)] });
    }
    const right = beside ? tabs.indexOf(beside) : -1;
    return { tabs, drafts: names, current: Math.max(0, tabs.indexOf(was)), right, pane: session.split && right >= 0 ? session.pane : 0, split: session.split, options: session.options, macro: session.macro };
}
function readSession(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { return { tabs: [], current: 0, right: -1, pane: 0, split: false, options: options(null), macro: [] }; }
    if (!o || o.version !== VERSION || !Array.isArray(o.tabs)) return { tabs: [], current: 0, right: -1, pane: 0, split: false, options: options(null), macro: [] };
    const seen = [], tabs = [];
    for (const t of o.tabs) {
        if (!t || !/^t[a-z0-9]{1,31}$/.test(t.id) || seen.indexOf(t.id) >= 0) continue;
        const file = typeof t.file === "string" && t.file[0] === "/" ? t.file : "";
        seen.push(t.id);
        tabs.push({ id: t.id, file, number: Number.isInteger(t.number) ? t.number : 0, enc: ENCODINGS.indexOf(t.enc) >= 0 ? t.enc : "UTF-8", bom: t.bom === true,
            stamp: typeof t.stamp === "string" ? t.stamp : "none", lang: typeof t.lang === "string" ? t.lang : "", marks: (Array.isArray(t.marks) ? t.marks : []).filter(m => Number.isInteger(m) && m >= 0),
            views: [0, 1].map(i => _view(Array.isArray(t.views) ? t.views[i] : null)) });
    }
    return { tabs, current: Math.max(0, Math.min(tabs.length - 1, Number.isInteger(o.current) ? o.current : 0)), right: Number.isInteger(o.right) ? o.right : -1, pane: o.pane === 1 ? 1 : 0, split: o.split === true, options: options(o.options), macro: macro(o.macro) };
}
function afterClose(current, closed, count) {
    if (closed < current) return current - 1;
    return Math.max(0, Math.min(current, count - 2));
}
function moved(list, from, to) {
    const out = list.slice();
    out.splice(to, 0, out.splice(from, 1)[0]);
    return out;
}
function movedCurrent(current, from, to) {
    if (current === from) return to;
    return current + (from < current && to >= current ? -1 : from > current && to <= current ? 1 : 0);
}

if (typeof module !== "undefined")
    module.exports = { ENCODINGS, OPTIONS, options, hexRows, trouble, parseOpen, nameOf, dirOf, eolName, encName, freshId, freshNumber, sizeName, writeSession, readSession, readStart, afterClose, moved, movedCurrent };
