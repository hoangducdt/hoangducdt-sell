const _MODES = ["open", "save", "saveFiles"];
const _NAME_BYTES = 255;

function _abs(p) { return typeof p === "string" && p.charAt(0) === "/"; }
function _plain(seg) {
    try { return decodeURIComponent(String(seg || "")); } catch (e) { return ""; }
}
function _encPieceOk(seg) {
    if (typeof seg !== "string" || !/^(?:[^%/\u0000]|%[0-9A-Fa-f]{2})+$/.test(seg)) return false;
    const raw = seg.replace(/%([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    return raw !== "." && raw !== ".." && raw.indexOf("/") < 0 && raw.indexOf("\u0000") < 0;
}
function _pieceOk(plain) { return plain !== "" && plain !== "." && plain !== ".." && plain.indexOf("/") < 0 && plain.indexOf("\u0000") < 0; }

function request(text) {
    let o;
    try { o = JSON.parse(String(text || "")); } catch (e) { return null; }
    if (!o || typeof o !== "object" || _MODES.indexOf(o.mode) < 0) return null;
    const filters = (Array.isArray(o.filters) ? o.filters : [])
        .filter(f => f && typeof f.name === "string" && Array.isArray(f.rules))
        .map(f => ({ name: f.name, rules: f.rules.filter(r => Array.isArray(r) && (r[0] === 0 || r[0] === 1) && typeof r[1] === "string" && r[1] !== "") }));
    const at = Number.isInteger(o.filter) && o.filter >= 0 && o.filter < filters.length ? o.filter : filters.length > 0 ? 0 : -1;
    return {
        mode: o.mode, title: String(o.title || ""), label: String(o.label || ""),
        multiple: o.mode === "open" && !!o.multiple, directory: o.mode === "open" && !!o.directory,
        filters, filter: at,
        name: String(o.name || ""), folder: _abs(o.folder) ? o.folder : "",
        files: (Array.isArray(o.files) ? o.files : []).filter(_encPieceOk),
    };
}

function heading(req) {
    if (req.title) return req.title;
    if (req.mode === "save") return "Lưu tệp";
    if (req.mode === "saveFiles") return "Chọn thư mục để lưu";
    return req.directory ? "Chọn thư mục" : "Mở tệp";
}
function acceptLabel(req) {
    if (req.label) return req.label.replace(/_(_?)/g, (m, two) => two ? "_" : "");
    if (req.mode === "open") return req.directory ? "Chọn" : "Mở";
    return "Lưu";
}

function _esc(c) { return c.replace(/[.+^${}()|\\[\]*?/-]/g, "\\$&"); }
function _globRe(glob) {
    let body = "";
    for (let i = 0; i < glob.length; i++) {
        const c = glob.charAt(i);
        const end = c === "[" ? glob.indexOf("]", i + 2) : -1;
        if (c === "*") body += ".*";
        else if (c === "?") body += ".";
        else if (end > 0) {
            const inner = glob.slice(i + 1, end);
            const not = inner.charAt(0) === "!" || inner.charAt(0) === "^";
            body += "[" + (not ? "^" : "") + inner.slice(not ? 1 : 0).split("").map(x => x === "-" ? "-" : _esc(x)).join("") + "]";
            i = end;
        } else body += _esc(c);
    }
    return new RegExp("^" + body + "$", "i");
}
function _ruleHits(rule, e) {
    if (rule[0] === 0) return _globRe(rule[1]).test(String(e.n || ""));
    const kinds = [String(e.m || "")].concat(Array.isArray(e.u) ? e.u : []);
    return rule[1].slice(-2) === "/*" ? kinds.some(m => m.indexOf(rule[1].slice(0, -1)) === 0) : kinds.indexOf(rule[1]) >= 0;
}
function shows(e, filter, req) {
    if (e.d) return true;
    if (req && (req.directory || req.mode === "saveFiles")) return false;
    if (!filter || !filter.rules || filter.rules.length === 0) return true;
    return filter.rules.some(r => _ruleHits(r, e));
}

function chosen(req, picked, here) {
    const list = picked || [];
    if (req.directory || req.mode === "saveFiles") {
        const dirs = list.filter(e => e.d).map(e => e.p);
        const out = dirs.length > 0 ? dirs : _abs(here) ? [here] : [];
        return req.multiple ? out : out.slice(0, 1);
    }
    const files = list.filter(e => !e.d).map(e => e.p);
    return req.multiple ? files : files.slice(0, 1);
}

function _utf8Bytes(s) { return encodeURIComponent(s).replace(/%[0-9A-F]{2}/g, "x").length; }
function saveName(text, encode) {
    const t = String(text || "").trim();
    if (!_pieceOk(t) || _utf8Bytes(t) > _NAME_BYTES) return "";
    return encode("/" + t).slice(1);
}

const NAME_MAX = 255;
function _units(name) {
    const out = [];
    for (let i = 0; i < name.length;) {
        if (name[i] === "%") {
            let j = i + 3, b = parseInt(name.slice(i + 1, i + 3), 16);
            if (b >= 0xC0) while (j < name.length && name[j] === "%" && (parseInt(name.slice(j + 1, j + 3), 16) & 0xC0) === 0x80) j += 3;
            out.push({ s: name.slice(i, j), n: (j - i) / 3 });
            i = j;
        } else {
            const c = String.fromCodePoint(name.codePointAt(i));
            out.push({ s: c, n: unescape(encodeURIComponent(c)).length });
            i += c.length;
        }
    }
    return out;
}
function _bytes(name) { return _units(name).reduce((a, u) => a + u.n, 0); }
function _numbered(name, n) {
    const dot = name.lastIndexOf(".");
    const tail = "%20(" + n + ")" + (dot > 0 ? name.slice(dot) : "");
    const room = NAME_MAX - _bytes(tail);
    if (room < 1) return _numbered(name.slice(0, dot), n);
    const stem = _units(dot > 0 ? name.slice(0, dot) : name);
    let left = stem.reduce((a, u) => a + u.n, 0);
    while (left > room) left -= stem.pop().n;
    return stem.map(u => u.s).join("") + tail;
}
function _fold(name) {
    try { return decodeURIComponent(name).toLowerCase(); } catch (e) { return name.toLowerCase(); }
}
function saveFilesTargets(here, files) {
    const list = files || [], used = new Set(list.map(_fold));
    const seen = new Set();
    return list.map(f => {
        let name = f;
        for (let n = 2; seen.has(_fold(name)) || name !== f && used.has(_fold(name)); n++) name = _numbered(f, n);
        seen.add(_fold(name));
        return here + "/" + name;
    });
}

function answer(req, paths, filter) {
    const list = paths || [];
    if (list.length === 0 || !list.every(_abs)) return "";
    return JSON.stringify({ uris: list.map(p => "file://" + p), filter: Number.isInteger(filter) ? filter : -1 });
}

const CONFIRM_MS = 600;
function tooSoon(askedAt, now) { return askedAt > 0 && now - askedAt < CONFIRM_MS; }

function needsLook(req) { return !!req && (req.mode === "save" || req.mode === "saveFiles"); }

function _base(p) { return String(p).slice(String(p).lastIndexOf("/") + 1); }
function decide(req, paths, kinds, confirmed) {
    if (!needsLook(req)) return { act: "go" };
    const list = paths || [], k = kinds || [];
    if (k.length !== list.length || list.length === 0) return { act: "refuse", why: "error", names: [] };
    const where = kind => list.filter((p, i) => k[i] === kind).map(_base);
    if (where("error").length > 0) return { act: "refuse", why: "error", names: where("error") };
    if (req.mode === "save" && k[0] === "folder") return { act: "enter", path: list[0] };
    if (where("folder").length > 0) return { act: "refuse", why: "folder", names: where("folder") };
    const key = list.filter((p, i) => k[i] === "file").join("\n");
    if (key !== "" && confirmed !== key) return { act: "ask", key, names: where("file") };
    return { act: "go" };
}

const PICKER_SH = 'b=$("$1/scripts/files-build.sh" </dev/null 2>&1) || { printf "%s\\n" "$b" | tail -n 1 | sed "s/^/!/"; exit 0; }; '
    + 'd=$(mktemp -d) || exit 1; trap \'rm -rf -- "$d"\' EXIT; r=$3; [ -z "$2" ] || [ -d "$2" ] || r=$4; '
    + 'SELL_PICK=$r SELL_PICK_OUT=$d/out "$1/scripts/app.sh" files >/dev/null 2>&1; [ ! -f "$d/out" ] || cat -- "$d/out"';
function _pickerFilter(f) {
    const s = String(f || ""), bar = s.indexOf("|");
    const name = (bar >= 0 ? s.slice(0, bar) : "").trim(), globs = (bar >= 0 ? s.slice(bar + 1) : s).trim().split(/\s+/).filter(g => g !== "");
    return { name: name || globs.join(" "), rules: globs.map(g => [0, g]) };
}
function pickerArgv(shellDir, opts, home, encode) {
    const o = opts || {};
    let start = String(o.start || "").replace(/^~(?=\/|$)/, String(home || ""));
    if (start.length > 1) start = start.replace(/\/+$/, "");
    const at = start.charAt(0) === "/", cut = start.lastIndexOf("/");
    const base = { mode: o.save ? "save" : "open", title: String(o.title || ""), directory: !o.save && !!o.folder, multiple: !o.save && !!o.multiple,
        filters: (o.filters || []).map(_pickerFilter).filter(f => f.rules.length > 0) };
    const asDir = Object.assign({}, base, at ? { folder: encode(start) } : {});
    const asFile = Object.assign({}, base, at ? { folder: encode(cut > 0 ? start.slice(0, cut) : "/") } : {}, at && o.save ? { name: start.slice(cut + 1) } : {});
    return ["sh", "-c", PICKER_SH, "sh", shellDir, at ? start : "", JSON.stringify(asDir), JSON.stringify(asFile)];
}
function pickerPaths(text) {
    let o;
    try { o = JSON.parse(String(text || "")); } catch (e) { return []; }
    const out = [];
    for (const u of o && Array.isArray(o.uris) ? o.uris : []) {
        if (String(u).indexOf("file:///") !== 0) continue;
        try { out.push(decodeURIComponent(String(u).slice(7))); } catch (e) {}
    }
    return out;
}
function pickerError(text) {
    const s = String(text || "");
    return s.charAt(0) === "!" ? s.slice(1).trim() || "?" : "";
}
function pickerPath(text) {
    let o;
    try { o = JSON.parse(String(text || "")); } catch (e) { return ""; }
    const u = o && Array.isArray(o.uris) ? String(o.uris[0] || "") : "";
    if (u.indexOf("file:///") !== 0) return "";
    try { return decodeURIComponent(u.slice(7)); } catch (e) { return ""; }
}

if (typeof module !== "undefined") module.exports = { pickerArgv, pickerPath, pickerPaths, pickerError, request, heading, acceptLabel, shows, chosen, saveName, saveFilesTargets, answer, needsLook, decide, tooSoon, CONFIRM_MS };
