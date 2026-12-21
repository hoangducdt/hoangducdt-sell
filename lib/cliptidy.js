const HEADER = "hoangducdt-clipboard 1";
const CHOICES = [0, 1, 6, 24, 168];

const EXPORT_SH = 'umask 077; out="$1"; tmp="$out.tmp.$$"; '
    + '{ printf "%s\\n" "' + HEADER + '"; cliphist list | while IFS= read -r l; do '
    + 'case "$l" in *"	[[ binary data "*) continue;; esac; '
    + 'printf "%s" "$l" | cliphist decode | base64 -w0; echo; done; } > "$tmp" && mv -f "$tmp" "$out" '
    + '|| { rm -f "$tmp"; exit 1; }; echo $(( $(wc -l < "$out") - 1 ))';

const IMPORT_SH = '[ "$(head -n1 -- "$1")" = "' + HEADER + '" ] || exit 3; '
    + 't=$(mktemp) || exit 1; tail -n +2 -- "$1" | tac | { n=0; while IFS= read -r b; do '
    + '[ -n "$b" ] || continue; printf "%s" "$b" | base64 -d > "$t" 2>/dev/null && [ -s "$t" ] && cliphist store < "$t" && n=$((n+1)); '
    + 'done; echo "$n"; }; rm -f "$t"';

const START_SH = '[ -e "$1" ] && exit 0; cliphist wipe; rm -rf "$2"; mkdir -p "$(dirname "$1")" && : > "$1"';

function exportArgv(file) { return ["sh", "-c", EXPORT_SH, "sh", String(file)]; }
function importArgv(file) { return ["sh", "-c", IMPORT_SH, "sh", String(file)]; }
function startArgv(flag, imageCache) { return ["sh", "-c", START_SH, "sh", String(flag), String(imageCache)]; }

function hours(h) { return CHOICES.indexOf(Number(h)) >= 0 ? Number(h) : 0; }

function due(last, now, h) {
    h = hours(h);
    if (!h) return "";
    if (!(last > 0) || last > now) return "mark";
    return now - last >= h * 3600000 ? "wipe" : "";
}

function exportName(d) {
    const p = n => String(n).padStart(2, "0");
    return "clipboard-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + ".txt";
}

if (typeof module !== "undefined") module.exports = { HEADER, CHOICES, exportArgv, importArgv, startArgv, hours, due, exportName };
