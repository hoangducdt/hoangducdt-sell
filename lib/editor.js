const ENCODINGS = ["UTF-8", "UTF-16LE", "UTF-16BE", "WINDOWS-1258", "TCVN", "VISCII", "WINDOWS-1250", "WINDOWS-1251", "WINDOWS-1252", "WINDOWS-1253", "WINDOWS-1254", "WINDOWS-1255", "WINDOWS-1256", "WINDOWS-1257", "ISO-8859-1", "ISO-8859-2", "ISO-8859-3", "ISO-8859-4", "ISO-8859-5", "ISO-8859-6", "ISO-8859-7", "ISO-8859-8", "ISO-8859-9", "ISO-8859-13", "ISO-8859-14", "ISO-8859-15", "KOI8-R", "KOI8-U", "MACINTOSH", "MAC-CYRILLIC", "CP437", "CP737", "CP775", "CP850", "CP852", "CP855", "CP857", "CP858", "CP860", "CP861", "CP862", "CP863", "CP865", "CP866", "CP869", "TIS-620", "GB18030", "BIG5", "SHIFT_JIS", "EUC-JP", "EUC-KR", "UHC"];
const REGIONS = {};
for (const [region, list] of [["Việt", "WINDOWS-1258 TCVN VISCII"], ["Trung Âu", "WINDOWS-1250 ISO-8859-2 CP852"], ["Kirin", "WINDOWS-1251 ISO-8859-5 KOI8-R KOI8-U MAC-CYRILLIC CP855 CP866"], ["Tây Âu", "WINDOWS-1252 ISO-8859-1 ISO-8859-15 CP437 CP850 CP858 CP860 CP863 MACINTOSH"], ["Hy Lạp", "WINDOWS-1253 ISO-8859-7 CP737 CP869"], ["Thổ Nhĩ Kỳ", "WINDOWS-1254 ISO-8859-3 ISO-8859-9 CP857"], ["Do Thái", "WINDOWS-1255 ISO-8859-8 CP862"], ["Ả Rập", "WINDOWS-1256 ISO-8859-6"], ["Baltic", "WINDOWS-1257 ISO-8859-4 ISO-8859-13 CP775"], ["Celtic", "ISO-8859-14"], ["Bắc Âu", "CP861 CP865"], ["Thái", "TIS-620"], ["Trung Quốc", "GB18030 BIG5"], ["Nhật", "SHIFT_JIS EUC-JP"], ["Hàn", "EUC-KR UHC"]]) for (const e of list.split(" ")) REGIONS[e] = region;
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
const OPTIONS = { wrap: false, hidden: false, symbols: false, map: false, suggest: true, zoom: 0, bar: true, ends: false, guides: false, wrapMark: false, docs: false, files: false, tree: "", syncRows: false, syncColumns: false, autoPair: false, autoIndent: true, spaces: false, tab: 4, backup: false, newEnc: "UTF-8", newBom: false, newEol: "\n", stamp: "yyyy-MM-dd HH:mm", command: "", keys: {} };
function options(o) {
    const out = {};
    for (const k in OPTIONS) out[k] = o && typeof o[k] === typeof OPTIONS[k] ? o[k] : OPTIONS[k];
    if ([2, 3, 4, 8].indexOf(out.tab) < 0) out.tab = 4;
    if (ENCODINGS.indexOf(out.newEnc) < 0) out.newEnc = "UTF-8";
    if (["\n", "\r\n", "\r"].indexOf(out.newEol) < 0) out.newEol = "\n";
    const keys = {};
    if (out.keys && !Array.isArray(out.keys)) for (const k in out.keys) if (typeof out.keys[k] === "string") keys[k] = out.keys[k];
    out.keys = keys;
    out.zoom = Math.max(-6, Math.min(24, Math.round(out.zoom) || 0));
    return out;
}
function macro(list) { return (Array.isArray(list) ? list : []).filter(s => Array.isArray(s) && typeof s[0] === "string").slice(0, 5000); }
function macros(list) { return (Array.isArray(list) ? list : []).filter(m => m && typeof m.name === "string" && m.name).map(m => ({ name: m.name, steps: macro(m.steps) })).filter(m => m.steps.length).slice(0, 100); }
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
function paths(list) { return (Array.isArray(list) ? list : []).filter(p => typeof p === "string" && p[0] === "/").slice(0, 30); }
function writeSession(docs, current, split, more) {
    return JSON.stringify({ version: VERSION, current, right: more && Number.isInteger(more.right) ? more.right : -1, pane: more && more.pane === 1 ? 1 : 0, split, options: options(more && more.options), macro: macro(more && more.macro), macros: macros(more && more.macros), closed: paths(more && more.closed), tabs: docs.map(d => ({ id: d.id, file: d.file, number: d.number, enc: d.enc, bom: d.bom, stamp: d.stamp, lang: d.lang || "", pinned: d.pinned === true, tint: d.tint || 0, locked: d.locked === true, title: d.title || "",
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
        tabs.push({ id, file: "", number, enc: "UTF-8", bom: false, stamp: "none", lang: "", pinned: false, tint: 0, locked: false, title: "", marks: [], views: [_view(null), _view(null)] });
    }
    const right = beside ? tabs.indexOf(beside) : -1;
    return { tabs, drafts: names, current: Math.max(0, tabs.indexOf(was)), right, pane: session.split && right >= 0 ? session.pane : 0, split: session.split, options: session.options, macro: session.macro, macros: session.macros, closed: session.closed };
}
function readSession(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { return { tabs: [], current: 0, right: -1, pane: 0, split: false, options: options(null), macro: [], macros: [], closed: [] }; }
    if (!o || o.version !== VERSION || !Array.isArray(o.tabs)) return { tabs: [], current: 0, right: -1, pane: 0, split: false, options: options(null), macro: [], macros: [], closed: [] };
    const seen = [], tabs = [];
    for (const t of o.tabs) {
        if (!t || !/^t[a-z0-9]{1,31}$/.test(t.id) || seen.indexOf(t.id) >= 0) continue;
        const file = typeof t.file === "string" && t.file[0] === "/" ? t.file : "";
        seen.push(t.id);
        tabs.push({ id: t.id, file, number: Number.isInteger(t.number) ? t.number : 0, enc: ENCODINGS.indexOf(t.enc) >= 0 ? t.enc : "UTF-8", bom: t.bom === true,
            stamp: typeof t.stamp === "string" ? t.stamp : "none", lang: typeof t.lang === "string" ? t.lang : "", pinned: t.pinned === true, tint: Number.isInteger(t.tint) && t.tint > 0 && t.tint < 6 ? t.tint : 0, locked: t.locked === true, title: typeof t.title === "string" ? t.title.slice(0, 200) : "", marks: (Array.isArray(t.marks) ? t.marks : []).filter(m => Number.isInteger(m) && m >= 0),
            views: [0, 1].map(i => _view(Array.isArray(t.views) ? t.views[i] : null)) });
    }
    return { tabs, current: Math.max(0, Math.min(tabs.length - 1, Number.isInteger(o.current) ? o.current : 0)), right: Number.isInteger(o.right) ? o.right : -1, pane: o.pane === 1 ? 1 : 0, split: o.split === true, options: options(o.options), macro: macro(o.macro), macros: macros(o.macros), closed: paths(o.closed) };
}
function entries(out) {
    const list = String(out ?? "").split("\0").filter(x => x).map(x => ({ folder: x[0] === "d", name: x.slice(2) })).filter(x => x.name !== ".git");
    return list.sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name));
}
function pathIn(text, folder, home) {
    const t = String(text ?? "").trim().replace(/^file:\/\//, "").replace(/^["'<(]+|["'>),;]+$/g, "");
    if (!t || /\n/.test(t)) return "";
    const full = t[0] === "/" ? t : t === "~" || t.indexOf("~/") === 0 ? home + t.slice(1) : folder.replace(/\/$/, "") + "/" + t, out = [];
    for (const p of full.split("/")) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
    return "/" + out.join("/");
}
function pathBefore(line, c) { const m = /(?:~|\.{1,2})?(?:\/|[\w.@+-]+\/)[^\s"'<>|*?`()]*$/.exec(line.slice(Math.max(0, c - 400), c)); return m ? m[0] : ""; }
const COMMAND_SLOTS = { file: "${3}", dir: "${4}", name: "${5}", word: "${6}", line: "${7}" };
function commandLine(text) {
    const t = String(text), stack = [""], inner = { "": x => '"' + x + '"', '"': x => x, "'": x => "'\"" + x + "\"'" };
    let out = "";
    for (let i = 0; i < t.length; i++) {
        const c = t[i], q = stack[stack.length - 1], m = c === "{" && t[i - 1] !== "$" ? /^\{(file|dir|name|word|line)\}/.exec(t.slice(i, i + 6)) : null;
        if (m) { out += inner[q](COMMAND_SLOTS[m[1]]); i += m[0].length - 1; continue; }
        if (c === "\\" && q !== "'") { out += c + (t[i + 1] ?? ""); i++; continue; }
        if (c === "'" && q !== '"' || c === '"' && q !== "'") stack[stack.length - 1] = q ? "" : c;
        else if (c === "(" && (!q || q === '"' && t[i - 1] === "$")) stack.push("");
        else if (c === ")" && !q && stack.length > 1) stack.pop();
        out += c;
    }
    return out;
}
function commandArgv(text, v, after) {
    return ["sh", "-c", 'cd -- "$1"; eval "$2"; ' + after, "sh", v.dir, commandLine(text)].concat(["file", "dir", "name", "word", "line"].map(k => String(v[k] ?? "")));
}
function codeRange(text) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(text ?? "");
    if (!m) return "";
    const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]), u = n => "\\u" + n.toString(16).padStart(4, "0");
    return a <= b && b <= 65535 ? "[" + u(a) + "-" + u(b) + "]" : "";
}

function stampEvent(now, stamp, changed, saving) {
    if (!now || now === stamp || saving) return "same";
    if (now === "none") return "lost";
    return changed ? "outside" : "reload";
}

if (typeof module !== "undefined")
    module.exports = { stampEvent, ENCODINGS, OPTIONS, options, hexRows, trouble, parseOpen, nameOf, dirOf, eolName, encName, freshId, freshNumber, sizeName, REGIONS, macros, entries, pathIn, pathBefore, commandLine, commandArgv, codeRange, writeSession, readSession, readStart };
