const FORMATS = [
    { ext: ".zip", label: "ZIP", lock: true },
    { ext: ".7z", label: "7z", lock: false },
    { ext: ".tar.gz", label: "tar.gz", lock: false },
    { ext: ".tar.zst", label: "tar.zst", lock: false },
    { ext: ".tar.xz", label: "tar.xz", lock: false }
];
const _NAMES = /\.(zip|7z|rar|tar|tgz|tbz2?|txz|tzst|tlz|cbz|cbr|cb7|cpio|cab|lzh|lha|iso|gz|xz|zst|bz2|lz4|lzma|lz)$/i;
const _WHOLE_EXT = /\.tar\.[a-z0-9]{1,4}$/i;
const _LAST_EXT = /\.[^.]*$/;

function _abs(p) { return typeof p === "string" && p.charAt(0) === "/"; }
function isArchive(e) { return !!e && !e.d && !e.b && _NAMES.test(String(e.n || "")); }
function items(list) {
    const l = list || [];
    if (!l.length || l.some(e => !e || e.b)) return [];
    return (l.every(isArchive) ? ["extractHere", "extractTo"] : []).concat(["pack"]);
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
function packLine(id, src, dir, name, ext, secret) {
    const list = (src || []).filter(_abs);
    if (!list.length || !_abs(dir) || !name) return "";
    const f = format(ext);
    return JSON.stringify({ id, op: "pack", src: list, dir, name, ext: f.ext, secret: f.lock ? String(secret || "") : "" });
}
function extractLine(id, src, dir, secret) {
    const list = (src || []).filter(_abs);
    return list.length && _abs(dir) ? JSON.stringify({ id, op: "extract", src: list, dir, secret: String(secret || "") }) : "";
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
    module.exports = { FORMATS, isArchive, items, commands, stem, firstName, freeName, format, packLine, extractLine, wantSecret, pickArgv, pickedDir };
