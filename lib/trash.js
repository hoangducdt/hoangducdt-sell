const ADDRESS = "trash:///";
const ROOTS_SH = `u=$(id -u)
[ -d "$1" ] && printf "%s\\t%s\\t/\\n" "$(stat -L -c %d:%i -- "$1")" "$1"
while read -r src at rest; do
  case "$src" in /dev/*) ;; *) continue;; esac
  case "$at" in *\\\\*) at=$(printf "%b" "$(printf "%s" "$at" | sed "s/\\\\\\\\/\\\\\\\\0/g")");; esac
  for t in "\${at%/}/.Trash-$u" "\${at%/}/.Trash/$u"; do
    [ -d "$t/info" ] && [ ! -L "$t" ] && [ -O "$t" ] && printf "%s\\t%s\\t%s\\n" "$(stat -c %d:%i -- "$t")" "$t" "$at"
  done
done < "$2"
exit 0`;
function rootsArgv(home, mounts) { return ["sh", "-c", ROOTS_SH, "sh", home, mounts || "/proc/self/mounts"]; }
function parseRoots(text) {
    const seen = {}, out = [];
    for (const line of String(text || "").split("\n")) {
        const [id, dir, top] = line.split("\t");
        if (!top || !_dirOk(dir) || seen[id]) continue;
        seen[id] = true;
        out.push({ dir, top });
    }
    return out;
}
const LIST_SH = `while [ $# -ge 2 ]; do
  printf "T\\037%s\\037%s\\0" "$1" "$2"
  [ -d "$1/files" ] && find "$1/files/" -mindepth 1 -maxdepth 1 -printf "F\\037%f\\037%y\\037%s\\0"
  [ -d "$1/info" ] && find "$1/info/" -maxdepth 1 -type f -name "*.trashinfo" -exec awk '/^(Path|DeletionDate)=/{ n = FILENAME; sub(/.*\\//, "", n); sub(/\\.trashinfo$/, "", n); printf "I\\037%s\\037%s%c", n, $0, 0 }' {} +
  shift 2
done 2>/dev/null
exit 0`;
function listArgs(roots) { return [].concat(...(roots || []).map(r => [r.dir, r.top])); }

function _decode(p) { try { return decodeURIComponent(p); } catch (e) { return p; } }
function _date(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
}
function parse(text) {
    const out = [];
    let root = null, files = Object.create(null), by = Object.create(null);
    const flush = () => {
        for (const n in by) {
            const e = by[n], f = files[n];
            if (!root || !e.path) continue;
            const path = e.path.charAt(0) === "/" ? e.path : (root.top === "/" ? "" : root.top) + "/" + e.path;
            out.push({ p: root.dir + "/files/" + n, dir: root.dir, name: n, n: path.slice(path.lastIndexOf("/") + 1), path, deleted: e.deleted, d: !!f && f.kind === "d", s: f && f.kind !== "d" ? f.size : -1 });
        }
        files = Object.create(null); by = Object.create(null);
    };
    for (const line of String(text || "").split("\0")) {
        const c = line.split("\x1f");
        if (c[0] === "T" && c.length === 3) { flush(); root = { dir: c[1], top: c[2] }; }
        else if (c[0] === "F" && c.length === 4) files[c[1]] = { kind: c[2], size: Number(c[3]) || 0 };
        else if (c[0] === "I" && c.length >= 3) {
            const kv = c.slice(2).join("\x1f"), e = by[c[1]] || (by[c[1]] = { path: "", deleted: 0 });
            if (!e.path && kv.indexOf("Path=") === 0) e.path = _decode(kv.slice(5));
            else if (!e.deleted && kv.indexOf("DeletionDate=") === 0) e.deleted = _date(kv.slice(13));
        }
    }
    flush();
    return out.sort((a, b) => b.deleted - a.deleted);
}
const SORTS = {
    name: (a, b) => a.n < b.n ? -1 : a.n > b.n ? 1 : 0,
    path: (a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
    date: (a, b) => a.deleted - b.deleted,
    size: (a, b) => a.s - b.s,
};
function arrange(entries, query, sort, fold) {
    const q = fold(String(query || "")).trim(), by = SORTS[sort.key] || SORTS.date, k = sort.desc ? -1 : 1;
    return (entries || []).filter(e => !q || fold(e.n).indexOf(q) >= 0).sort((a, b) => k * by(a, b) || SORTS.name(a, b));
}

function _dirOk(d) { const s = String(d || ""); return s.charAt(0) === "/" && /\/(Trash|\.Trash-\d+|\.Trash\/\d+)$/.test(s) && s.split("/").indexOf("..") < 0; }
function _nameOk(n) { const s = String(n || ""); return s !== "" && s !== "." && s !== ".." && s.indexOf("/") < 0; }
function _pathOk(p) { const s = String(p || ""); return s.charAt(0) === "/" && s.length > 1 && s.split("/").indexOf("..") < 0; }

function ensureArgv(dir) {
    return _dirOk(dir) ? ["sh", "-c", 'umask 077; mkdir -p -- "$1/files" "$1/info"', "sh", dir] : null;
}
const RESTORE_SH = `r=0
while [ $# -ge 3 ]; do
  s="$1/files/$2"; up="\${3%/*}"
  if [ -e "$3" ] || [ -L "$3" ]; then echo "exists: $3" >&2; r=3
  elif mkdir -p -- "\${up:-/}" && mv -nT -- "$s" "$3" && [ ! -e "$s" ] && [ ! -L "$s" ]; then rm -f -- "$1/info/$2.trashinfo"
  elif [ $r = 0 ]; then r=1
  fi
  shift 3
done
exit $r`;
const PURGE_SH = `r=0
while [ $# -ge 2 ]; do
  rm -rf -- "$1/files/$2" && rm -f -- "$1/info/$2.trashinfo" || r=1
  shift 2
done
exit $r`;
const EMPTY_SH = `r=0
for t; do
  (umask 077; mkdir -p -- "$t/files" "$t/info") || { r=1; continue; }
  rm -f -- "$t/directorysizes"
  find "$t/files/" -mindepth 1 -delete || r=1
  [ -r "$t/files" ] && [ -x "$t/files" ] || { r=1; continue; }
  find "$t/info/" -mindepth 1 -maxdepth 1 -name "*.trashinfo" -exec sh -c 'd=$1; shift; for i; do n=\${i##*/}; n=\${n%.trashinfo}; [ -e "$d/$n" ] || [ -L "$d/$n" ] || printf "%s\\0" "$i"; done' sh "$t/files" {} + | xargs -0r rm -rf -- || r=1
done
exit $r`;
const BATCH = 400;
function _batches(script, list, args) {
    const out = [];
    for (let i = 0; i < list.length; i += BATCH) out.push(["sh", "-c", script, "sh"].concat(...list.slice(i, i + BATCH).map(args)));
    return out;
}
function restoreArgvs(list) {
    if (!Array.isArray(list) || !list.every(e => e && _dirOk(e.dir) && _nameOk(e.name) && _pathOk(e.path))) return [];
    return _batches(RESTORE_SH, list, e => [e.dir, e.name, e.path]);
}
function purgeArgvs(list) {
    if (!Array.isArray(list) || !list.every(e => e && _dirOk(e.dir) && _nameOk(e.name))) return [];
    return _batches(PURGE_SH, list, e => [e.dir, e.name]);
}
function emptyArgv(dirs) {
    return Array.isArray(dirs) && dirs.length && dirs.every(_dirOk) ? ["sh", "-c", EMPTY_SH, "sh"].concat(dirs) : null;
}
function expired(entries, now, days) {
    if (!(days > 0)) return [];
    return (entries || []).filter(e => e.deleted > 0 && now - e.deleted > days * 86400000);
}

if (typeof module !== "undefined")
    module.exports = { ADDRESS, BATCH, rootsArgv, parseRoots, LIST_SH, listArgs, parse, arrange, ensureArgv, restoreArgvs, purgeArgvs, emptyArgv, expired };
