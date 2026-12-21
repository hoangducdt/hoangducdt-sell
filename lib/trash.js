const LIST_SH = '[ -d "$1/info" ] || exit 0; find "$1/info" -maxdepth 1 -type f -name "*.trashinfo" -exec awk ' +
    "'/^(Path|DeletionDate)=/{ n = FILENAME; sub(/.*\\//, \"\", n); sub(/\\.trashinfo$/, \"\", n); print n \"\\t\" $0 }' {} +";

function _decode(p) { try { return decodeURIComponent(p); } catch (e) { return p; } }
function _date(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
}
function parse(text) {
    const by = {};
    for (const line of String(text || "").split("\n")) {
        const tab = line.indexOf("\t");
        if (tab <= 0) continue;
        const name = line.slice(0, tab), kv = line.slice(tab + 1);
        const e = by[name] || (by[name] = { name, path: "", deleted: 0 });
        if (kv.indexOf("Path=") === 0) e.path = _decode(kv.slice(5));
        else if (kv.indexOf("DeletionDate=") === 0) e.deleted = _date(kv.slice(13));
    }
    return Object.keys(by).map(k => by[k]).filter(e => e.path).sort((a, b) => b.deleted - a.deleted);
}

function _dirOk(d) { const s = String(d || ""); return s.charAt(0) === "/" && /\/Trash$/.test(s) && s.split("/").indexOf("..") < 0; }
function _nameOk(n) { const s = String(n || ""); return s !== "" && s !== "." && s !== ".." && s.indexOf("/") < 0 && s.indexOf("\n") < 0; }
function _pathOk(p) { const s = String(p || ""); return s.charAt(0) === "/" && s.length > 1 && s.split("/").indexOf("..") < 0; }

function restoreArgv(dir, e) {
    if (!_dirOk(dir) || !e || !_nameOk(e.name) || !_pathOk(e.path)) return null;
    return ["sh", "-c", '{ [ -e "$3" ] || [ -L "$3" ]; } && { echo "exists: $3" >&2; exit 3; }; mkdir -p -- "${3%/*}" && mv -- "$1/files/$2" "$3" && rm -f -- "$1/info/$2.trashinfo"',
            "sh", dir, e.name, e.path];
}
function purgeArgv(dir, names) {
    if (!_dirOk(dir) || !Array.isArray(names) || names.length === 0 || !names.every(_nameOk)) return null;
    return ["sh", "-c", 'd=$1; shift; for n; do rm -rf -- "$d/files/$n"; rm -f -- "$d/info/$n.trashinfo"; done', "sh", dir].concat(names);
}
function emptyArgv(dir) {
    if (!_dirOk(dir)) return null;
    return ["sh", "-c", 'rm -rf -- "$1/files" "$1/info" "$1/directorysizes" && mkdir -p -- "$1/files" "$1/info"', "sh", dir];
}
function expired(entries, now, days) {
    if (!(days > 0)) return [];
    return (entries || []).filter(e => e.deleted > 0 && now - e.deleted > days * 86400000).map(e => e.name);
}

if (typeof module !== "undefined")
    module.exports = { LIST_SH, parse, restoreArgv, purgeArgv, emptyArgv, expired };
