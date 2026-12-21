function argv(home, term, limit, db) {
    const hidden = String(term || "").trim().startsWith(".");
    const script = 'h=$1; t=$2; n=$3; r=$4; db=$5; hid=$6; p=; f=; ran=; '
        + 'pre="nice -n 10"; command -v ionice >/dev/null 2>&1 && pre="$pre ionice -c3"; '
        + 'trap \'[ -z "$p" ] || kill "$p" 2>/dev/null; [ -z "$f" ] || rm -f "$f"; exit 143\' TERM INT HUP; '
        + 'low() { $pre timeout 10 "$@" & p=$!; wait "$p"; s=$?; p=; return $s; }; '
        + 'if command -v plocate >/dev/null 2>&1 && [ -e "$db" ]; then f=$(mktemp) || exit 1; ran=1; '
        + 'low plocate -i -- "$h/" "$t" > "$f"; '
        + 'o=$(grep -iE -m "$n" -- "$r" "$f"); rm -f "$f"; f=; '
        + 'if [ -n "$o" ]; then printf "%s\\n" "$o"; exit 0; fi; fi; '
        + 'if command -v fd >/dev/null 2>&1; then low fd -i -F -a $hid --max-results "$n" -- "$t" "$h"; exit 0; fi; '
        + '[ -n "$ran" ] || echo @@none';
    return ["sh", "-c", script, "sh", String(home || ""), String(term || ""), String(Math.max(1, limit | 0 || 1)),
        nameRegex(home, term), String(db || "/var/lib/plocate/plocate.db"), hidden ? "-H" : ""];
}

function _ere(s) { return String(s || "").replace(/[.[\]()*+?{}|^$\\]/g, "\\$&"); }
function nameRegex(home, term) {
    const h = "^" + _ere(String(home || "").replace(/\/$/, ""));
    if (String(term || "").trim().startsWith(".")) return h + "/(.*/)?[^/]*" + _ere(term) + "[^/]*$";
    return h + "/([^./][^/]*/)*([^./][^/]*)?" + _ere(term) + "[^/]*$";
}

function parse(out, home, term, max) {
    const lines = String(out || "").split("\n").map(l => l.replace(/\/$/, "")).filter(l => l);
    if (lines.length === 1 && lines[0] === "@@none") return null;
    const h = String(home || "").replace(/\/$/, "");
    const wantHidden = String(term || "").trim().startsWith(".");
    const seen = {}, res = [];
    for (const p of lines) {
        if (!p.startsWith("/") || seen[p]) continue;
        if (h && p !== h && !p.startsWith(h + "/")) continue;
        const rel = h ? p.slice(h.length + 1) : p.slice(1);
        if (!wantHidden && rel.split("/").some(s => s.startsWith("."))) continue;
        seen[p] = true;
        const cut = p.lastIndexOf("/");
        const dir = p.slice(0, cut) || "/";
        res.push({ path: p, name: p.slice(cut + 1), dir: h && (dir === h || dir.startsWith(h + "/")) ? "~" + dir.slice(h.length) : dir });
        if (max && res.length >= max) break;
    }
    return res;
}

if (typeof module !== "undefined") module.exports = { argv, parse, nameRegex };
