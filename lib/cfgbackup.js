const NAME = /^config-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.json$/;
const EVERY = [0, 1, 24, 168];

function _2(n) { return (n < 10 ? "0" : "") + n; }
function fileName(d) {
    return "config-" + d.getFullYear() + _2(d.getMonth() + 1) + _2(d.getDate()) + "-" + _2(d.getHours()) + _2(d.getMinutes()) + _2(d.getSeconds()) + ".json";
}
function timeOf(file) {
    const m = NAME.exec(String(file || "").split("/").pop());
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
}
function parseList(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => NAME.test(l))
        .map(file => ({ file, time: timeOf(file) })).sort((a, b) => b.time - a.time);
}
function every(x) { const n = Number(x); return EVERY.indexOf(n) >= 0 ? n : 0; }
function keep(x) { const n = Math.round(Number(x)); return isFinite(n) && x !== undefined && x !== null ? Math.max(3, Math.min(100, n)) : 10; }
function due(newest, now, hours) { return hours > 0 && (!(newest > 0) || now - newest >= hours * 3600000); }

function snapshotArgv(src, dir, name, keepN, spare) {
    return ["sh", "-c", 'umask 077; s="$1"; d="$2"; n="$3"; k="$4"; spare="$5"; [ -f "$s" ] || exit 1; mkdir -p -- "$d" || exit 1; '
        + 'last=$(ls -1 "$d" 2>/dev/null | grep -E "^config-[0-9]{8}-[0-9]{6}\\.json$" | sort | tail -n 1); '
        + 'if [ -n "$last" ] && cmp -s -- "$s" "$d/$last"; then echo same; exit 0; fi; '
        + 'cp -- "$s" "$d/.$n.tmp" && mv -f -- "$d/.$n.tmp" "$d/$n" || { rm -f -- "$d/.$n.tmp"; exit 1; }; '
        + 'ls -1 "$d" | grep -E "^config-[0-9]{8}-[0-9]{6}\\.json$" | sort -r | tail -n +$((k + 1)) | while read -r f; do [ "$f" = "$spare" ] || rm -f -- "$d/$f"; done; '
        + 'echo "$n"', "sh", src, dir, name, String(keep(keepN)), String(spare || "")];
}

function parseBackup(text) {
    let o;
    try { o = JSON.parse(String(text || "")); } catch (e) { return null; }
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
}

if (typeof module !== "undefined") module.exports = { NAME, fileName, timeOf, parseList, every, keep, due, snapshotArgv, parseBackup };
