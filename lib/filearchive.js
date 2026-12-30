const FORMATS = [
    { ext: ".zip", label: "ZIP", lock: true, headerLock: false, split: true },
    { ext: ".7z", label: "7z", lock: true, headerLock: true, split: true },
    { ext: ".tar.gz", label: "tar.gz", lock: false, headerLock: false, split: false },
    { ext: ".tar.zst", label: "tar.zst", lock: false, headerLock: false, split: false },
    { ext: ".tar.xz", label: "tar.xz", lock: false, headerLock: false, split: false }
];
const LEVELS = [
    { id: 0, label: "Không nén" },
    { id: 1, label: "Nhanh" },
    { id: 5, label: "Chuẩn" },
    { id: 9, label: "Tối đa" }
];
const SPLITS = [
    { mb: 0, label: "Không chia" },
    { mb: 100, label: "100 MB" },
    { mb: 700, label: "700 MB" },
    { mb: 2048, label: "2 GB" }
];
const _NAMES = /\.(zip|7z|rar|tar|tgz|tbz2?|txz|tzst|tlz|cbz|cbr|cb7|cpio|cab|lzh|lha|iso|gz|xz|zst|bz2|lz4|lzma|lz|001|part\d+\.rar)$/i;
const _WHOLE_EXT = /\.tar\.[a-z0-9]{1,4}$/i;
const _LAST_EXT = /\.[^.]*$/;

function _abs(p) { return typeof p === "string" && p.charAt(0) === "/"; }
function isArchive(e) { return !!e && !e.d && !e.b && _NAMES.test(String(e.n || "")); }
function items(list) {
    const l = list || [];
    if (!l.length || l.some(e => !e || e.b)) return [];
    const base = l.every(isArchive) ? ["extractHere", "extractTo"] : [];
    if (l.length === 1 && isArchive(l[0])) base.unshift("browseArchive");
    return base.concat(["pack"]);
}
function commands(list) {
    return items(list).indexOf("extractHere") >= 0 ? [{ key: "extractHere", label: "Giải nén", icon: "unarchive" }] : [];
}
function stem(name) {
    const s = String(name || "");
    const cut = _WHOLE_EXT.test(s) ? s.replace(_WHOLE_EXT, "") : s.replace(_LAST_EXT, "");
    return cut || s;
}
function firstName(list, folder, fallback) {
    const one = (list || []).length === 1 ? list[0] : null;
    return (one ? (one.d ? one.name : stem(one.name)) : folder) || fallback;
}
function freeName(base, ext, taken) {
    let name = base;
    for (let i = 2; (taken || []).indexOf(name + ext) >= 0; i++) name = base + " (" + i + ")";
    return name;
}
function format(ext) { return FORMATS.find(f => f.ext === ext) || FORMATS[0]; }
function packLine(id, src, dir, name, ext, secret, opts) {
    const list = (src || []).filter(_abs);
    if (!list.length || !_abs(dir) || !name) return "";
    const f = format(ext);
    const payload = { id, op: "pack", src: list, dir, name, ext: f.ext, secret: f.lock ? String(secret || "") : "" };
    if (opts && typeof opts === "object") {
        if (typeof opts.level === "number") payload.level = opts.level;
        if (f.headerLock && opts.encryptNames && payload.secret) payload.encryptNames = true;
        if (f.split && opts.splitMB > 0) payload.splitMB = Math.round(opts.splitMB);
    }
    return JSON.stringify(payload);
}
function extractLine(id, src, dir, secret) {
    const list = (src || []).filter(_abs);
    return list.length && _abs(dir) ? JSON.stringify({ id, op: "extract", src: list, dir, secret: String(secret || "") }) : "";
}
function listLine(id, path, secret) {
    return _abs(path) ? JSON.stringify({ id, op: "archiveList", path, secret: String(secret || "") }) : "";
}
function previewLine(id, path, entry, secret) {
    return _abs(path) && entry ? JSON.stringify({ id, op: "archivePreview", path, entry: String(entry), secret: String(secret || "") }) : "";
}
function extractSelectedLine(id, path, entries, dir, secret, conflict) {
    const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
    if (!_abs(path) || !_abs(dir) || !list.length) return "";
    const payload = { id, op: "archiveExtractSelected", path, entries: list, dir, secret: String(secret || "") };
    if (conflict) payload.conflict = String(conflict);
    return JSON.stringify(payload);
}
function testLine(id, path, secret) {
    return _abs(path) ? JSON.stringify({ id, op: "archiveTest", path, secret: String(secret || "") }) : "";
}
function openLine(id, path, entries, dir, secret) {
    const list = (entries || []).filter(Boolean);
    return _abs(path) && _abs(dir) && list.length ? JSON.stringify({ id, op: "archiveOpen", path, entries: list, dir, secret: String(secret || "") }) : "";
}
function addLine(id, path, src, into, secret, conflict) {
    const list = (src || []).filter(_abs);
    return _abs(path) && list.length ? JSON.stringify({ id, op: "archiveAdd", path, src: list, into: String(into || ""), secret: String(secret || ""), conflict: String(conflict || "") }) : "";
}
function notable(path) { return /\.zip$/i.test(String(path || "")); }
function noteLine(id, path, note, secret) {
    return _abs(path) ? JSON.stringify({ id, op: "archiveNote", path, note: String(note || ""), secret: String(secret || "") }) : "";
}
function topLevel(entries) {
    const out = [];
    for (const e of entries || []) {
        const top = String(e.path || "").split("/")[0];
        if (top && out.indexOf(top) < 0) out.push(top);
    }
    return out;
}
function pickAll(shown, picked) {
    const next = Object.assign({}, picked || {});
    for (const e of shown || []) next[e.path] = true;
    return next;
}
function summary(entries) {
    const s = { files: 0, dirs: 0, size: 0, packed: 0 };
    for (const e of entries || []) {
        if (e.dir) { s.dirs++; continue; }
        s.files++;
        s.size += Number(e.size) || 0;
        s.packed += Number(e.packed) || 0;
    }
    return s;
}
function ratio(size, packed) { return size > 0 && packed > 0 ? Math.round(packed * 100 / size) + "%" : ""; }
function editable(path) { return /\.(zip|7z|tar|tar\.(gz|xz|zst|bz2)|tgz|txz|tzst|tbz2?)$/i.test(String(path || "")); }
function inFolder(entries, folder) {
    const from = folder ? folder + "/" : "", dirs = new Map(), files = [];
    for (const e of entries || []) {
        if (!e.path.startsWith(from) || e.path === folder) continue;
        const rest = e.path.slice(from.length), cut = rest.indexOf("/");
        if (cut < 0 && !e.dir) { files.push(Object.assign({ name: rest }, e)); continue; }
        const name = cut < 0 ? rest : rest.slice(0, cut);
        if (!name) continue;
        const d = dirs.get(name) || { name, path: from + name, dir: true, size: 0, encrypted: false };
        d.size += e.dir ? 0 : e.size;
        dirs.set(name, d);
    }
    const by = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
    return Array.from(dirs.values()).sort(by).concat(files.sort(by));
}
function dragged(path, selected) { return (selected || []).includes(path) ? outermost(selected) : [path]; }
function outermost(paths) { return (paths || []).filter(p => !paths.some(q => q !== p && p.startsWith(q + "/"))); }
function found(entries, query) {
    const q = String(query || "").trim().toLowerCase();
    return (entries || []).filter(e => e.path.toLowerCase().includes(q)).map(e => Object.assign({ name: e.path }, e));
}
function deleteLine(id, path, entries, secret) {
    const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
    return _abs(path) && list.length ? JSON.stringify({ id, op: "archiveDelete", path, entries: list, secret: String(secret || "") }) : "";
}
function renameLine(id, path, entry, newName, secret) {
    return _abs(path) && entry && newName ? JSON.stringify({ id, op: "archiveRename", path, entry: String(entry), newName: String(newName), secret: String(secret || "") }) : "";
}
function wantSecret(failed) {
    const locked = [], rest = [];
    for (const f of failed || []) (f.code === "password" ? locked : rest).push(f);
    return { locked: locked.map(f => ({ path: f.path, name: f.name })), rest };
}
const PICK_SH = 'd=$(mktemp -d) || exit 1; trap \'rm -rf -- "$d"\' EXIT; SELL_PICK=$2 SELL_PICK_OUT=$d/out "$1/scripts/app.sh" files >/dev/null 2>&1; [ ! -f "$d/out" ] || cat -- "$d/out"';
function pickArgv(shellDir, folder, title, label) {
    return ["sh", "-c", PICK_SH, "sh", shellDir, JSON.stringify({ mode: "open", directory: true, folder, title, label })];
}
function pickedDir(text) {
    let o;
    try { o = JSON.parse(String(text || "")); } catch (e) { return ""; }
    const u = o && Array.isArray(o.uris) ? String(o.uris[0] || "") : "";
    return u.indexOf("file:///") === 0 ? u.slice(7) : "";
}

if (typeof module !== "undefined")
    module.exports = {
        FORMATS, LEVELS, SPLITS, isArchive, items, commands, stem, firstName, freeName, format,
        packLine, extractLine, listLine, previewLine, extractSelectedLine, testLine, openLine, addLine, editable, inFolder, dragged, outermost, found, deleteLine, renameLine,
        wantSecret, pickArgv, pickedDir, notable, noteLine, topLevel, pickAll, summary, ratio
    };
