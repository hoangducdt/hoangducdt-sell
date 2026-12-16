// 6.74: the dashboard's pins — folders / files (opened with xdg-open) and command shortcuts (sh -c).
// Stored in dashboard.pins as [{ kind: "path" | "cmd", label, icon, target }].
// Plain functions (no .pragma): also loaded by node for the tests.

var MAX = 24;
var EXT = [
    [/\.pdf$/i, "picture_as_pdf"], [/\.(png|jpe?g|gif|webp|avif|svg|bmp|heic)$/i, "image"],
    [/\.(mp3|flac|ogg|opus|wav|m4a)$/i, "music_note"], [/\.(mp4|mkv|webm|mov|avi)$/i, "movie"],
    [/\.(zip|tar|gz|xz|zst|7z|rar)$/i, "folder_zip"], [/\.(sh|py|js|ts|rs|go|c|cpp|qml|json|toml|kdl)$/i, "code"]
];

function fromPath(path, isDir) {
    var p = String(path == null ? "" : path).trim();
    if (p.charAt(0) !== "/") return null;
    if (p.length > 1) p = p.replace(/\/+$/, "");
    var name = p === "/" ? "/" : p.slice(p.lastIndexOf("/") + 1);
    var icon = "folder";
    if (!isDir) {
        icon = "description";
        for (var i = 0; i < EXT.length; i++) if (EXT[i][0].test(name)) { icon = EXT[i][1]; break; }
    }
    return { kind: "path", label: name, icon: icon, target: p };
}

function fromCommand(cmd, label) {
    var c = String(cmd == null ? "" : cmd).trim();
    if (!c) return null;
    var l = String(label == null ? "" : label).trim();
    return { kind: "cmd", label: l || c.split(/\s+/)[0], icon: "terminal", target: c };
}

function _ok(p) {
    return !!p && typeof p.target === "string" && typeof p.label === "string"
        && (p.kind === "cmd" ? p.target.trim() !== "" : p.kind === "path" && p.target.charAt(0) === "/");
}
function _same(a, b) { return a.kind === b.kind && a.target === b.target; }

function clean(list) {
    var out = [];
    var l = Array.isArray(list) ? list : (list && typeof list === "object" && typeof list.length === "number" ? Array.prototype.slice.call(list) : []);
    for (var i = 0; i < l.length && out.length < MAX; i++) {
        var p = l[i];
        if (!_ok(p) || out.some(function (q) { return _same(q, p); })) continue;
        out.push({ kind: p.kind, label: p.label, icon: typeof p.icon === "string" && p.icon ? p.icon : (p.kind === "cmd" ? "terminal" : "folder"), target: p.target });
    }
    return out;
}
function add(list, p) { return clean(clean(list).concat(p ? [p] : [])); }
function remove(list, i) { var l = clean(list); l.splice(i, 1); return l; }
function move(list, i, d) {
    var l = clean(list), j = i + d;
    if (i < 0 || i >= l.length || j < 0 || j >= l.length) return l;
    var t = l[i]; l[i] = l[j]; l[j] = t;
    return l;
}

function argv(p) {
    if (!_ok(p)) return null;
    return p.kind === "cmd" ? ["sh", "-c", p.target.trim()] : ["xdg-open", p.target];
}

if (typeof module !== "undefined") module.exports = { MAX, fromPath, fromCommand, clean, add, remove, move, argv };
