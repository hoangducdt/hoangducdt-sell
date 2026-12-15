// Launcher "@" mode (5.80): find files and folders anywhere in the home folder by name — plocate's
// index when it is there (fast), else fd (walks the folder; hidden and .gitignore'd paths skipped unless
// the term starts with "."),
// run only while typing (debounced), never in the background.

// The search command: prints one absolute path per line, or "@@none" when neither tool is installed.
// home: the home folder (no trailing slash) · term: what was typed · limit: the most lines to read.
// Both tools match the name (the last part), not the whole path: a term that is part of the home
// path itself ("/home/<name>") would otherwise match every file.
// plocate's index found nothing (a file newer than its last update): fd walks the folder instead.
// Both run at low priority (nice, idle I/O) and are stopped after 10 s. A term starting with "." looks
// into hidden folders too (fd -H; plocate's regex lets them in). db: plocate's index (tests).
// Each tool runs as a job the script waits on: stopped (a newer term), the script stops it — before,
// the $(…) subshell, timeout and plocate / fd went on up to 10 s (audit 8 R5#F3). plocate ran and found
// nothing, no fd: no results, not "@@none" (audit 8 R4#M1).
function argv(home, term, limit, db) {
    const hidden = String(term || "").trim().startsWith(".");
    const script = 'h=$1; t=$2; n=$3; r=$4; db=$5; hid=$6; p=; f=; ran=; '
        + 'pre="nice -n 10"; command -v ionice >/dev/null 2>&1 && pre="$pre ionice -c3"; '
        + 'trap \'[ -z "$p" ] || kill "$p" 2>/dev/null; [ -z "$f" ] || rm -f "$f"; exit 143\' TERM INT HUP; '
        + 'low() { $pre timeout 10 "$@" & p=$!; wait "$p"; s=$?; p=; return $s; }; '
        + 'if command -v plocate >/dev/null 2>&1 && [ -e "$db" ]; then f=$(mktemp) || exit 1; ran=1; '
        // (plain patterns use the index — --regex read the whole of it each keystroke: ~1.6 s, ~18 s of CPU on a
        // 527 MB index, 4.34.1 R5-F8); the name regex then picks the first n from all it found (no -l: hidden paths
        // could fill a cap and hide the rest; the whole home folder is ~0.3 s)
        + 'low plocate -i -- "$h/" "$t" > "$f"; '
        + 'o=$(grep -iE -m "$n" -- "$r" "$f"); rm -f "$f"; f=; '
        + 'if [ -n "$o" ]; then printf "%s\\n" "$o"; exit 0; fi; fi; '
        + 'if command -v fd >/dev/null 2>&1; then low fd -i -F -a $hid --max-results "$n" -- "$t" "$h"; exit 0; fi; '
        + '[ -n "$ran" ] || echo @@none';
    return ["sh", "-c", script, "sh", String(home || ""), String(term || ""), String(Math.max(1, limit | 0 || 1)),
        nameRegex(home, term), String(db || "/var/lib/plocate/plocate.db"), hidden ? "-H" : ""];
}

// POSIX extended regex (grep -E over plocate's output): a path under home whose last part contains term literally.
function _ere(s) { return String(s || "").replace(/[.[\]()*+?{}|^$\\]/g, "\\$&"); }
// Hidden paths (a part starting with ".") are left out here unless the term starts with "." — after
// plocate's -l cut they would fill the list and leave nothing to show (audit 7).
function nameRegex(home, term) {
    const h = "^" + _ere(String(home || "").replace(/\/$/, ""));
    if (String(term || "").trim().startsWith(".")) return h + "/(.*/)?[^/]*" + _ere(term) + "[^/]*$";
    return h + "/([^./][^/]*/)*([^./][^/]*)?" + _ere(term) + "[^/]*$";
}

// The lines → [{ path, name, dir }] under home: hidden paths (a ".name" part — caches, configs)
// dropped unless the term itself starts with "."; "~" for home in dir; doubles once. null for "@@none".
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
