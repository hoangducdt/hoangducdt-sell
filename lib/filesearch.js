// Launcher "@" mode (5.80): find files and folders anywhere in the home folder by name — plocate's
// index when it is there (fast), else fd (walks the folder; hidden and .gitignore'd paths skipped),
// run only while typing (debounced), never in the background.

// The search command: prints one absolute path per line, or "@@none" when neither tool is installed.
// home: the home folder (no trailing slash) · term: what was typed · limit: the most lines to read.
// Both tools match the name (the last part), not the whole path: a term that is part of the home
// path itself ("/home/<name>") would otherwise match every file.
function argv(home, term, limit) {
    const script = 'h=$1; t=$2; n=$3; r=$4; '
        + 'if command -v plocate >/dev/null 2>&1 && [ -e /var/lib/plocate/plocate.db ]; then exec plocate -i -l "$n" --regex -- "$r"; fi; '
        + 'if command -v fd >/dev/null 2>&1; then exec fd -i -F -a --max-results "$n" -- "$t" "$h"; fi; '
        + 'echo @@none';
    return ["sh", "-c", script, "sh", String(home || ""), String(term || ""), String(Math.max(1, limit | 0 || 1)), nameRegex(home, term)];
}

// POSIX extended regex (plocate --regex): a path under home whose last part contains term literally.
function _ere(s) { return String(s || "").replace(/[.[\]()*+?{}|^$\\]/g, "\\$&"); }
function nameRegex(home, term) {
    return "^" + _ere(String(home || "").replace(/\/$/, "")) + "/(.*/)?[^/]*" + _ere(term) + "[^/]*$";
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
