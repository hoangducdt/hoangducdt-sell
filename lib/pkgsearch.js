// 6.39: package search in the launcher ("+" mode). services/PkgSearch.qml runs SEARCH_SH (the term and the
// AUR switch as $1 / $2, never in the script) when typing pauses; parse() reads its sections: the sync
// repos (pacman -Ss, offline), the foreign packages (installed AUR ones), Flatpak search + the installed
// Flatpak apps, and the AUR (its RPC through curl — the only part that leaves the machine, and only with
// software.searchAur on). install(): a repo package through pkexec and a Flatpak app inside the shell (log
// in Settings → Hệ thống → Phần mềm); an AUR package in a terminal with the helper, where the PKGBUILD is
// shown before building (as in 6.33.1, the shell never builds unreviewed AUR code on its own).

const SEARCH_SH = 't="$1"; '
    + 'echo "@pacman"; pacman -Ss -- "$t" 2>/dev/null; echo "@foreign"; pacman -Qmq 2>/dev/null; '
    + 'if command -v flatpak >/dev/null 2>&1; then echo "@flatpak"; '
    + 'timeout 15 flatpak search --columns=application,name,description,version,remotes -- "$t" 2>/dev/null; '
    + 'echo "@flocal"; flatpak list --app --columns=application 2>/dev/null; fi; '
    + 'if [ "$2" = 1 ] && command -v curl >/dev/null 2>&1; then echo "@aur"; '
    + "curl -fsS --max-time 10 -G --data-urlencode \"arg=$t\" 'https://aur.archlinux.org/rpc/?v=5&type=search&by=name-desc' 2>/dev/null; echo; fi; "
    + 'echo "@end"';

// same rules as lib/software.js validPkg / validAppId
const PKG_RE = /^[A-Za-z0-9@_+][A-Za-z0-9@._+-]*$/;
const APP_ID_RE = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){2,}$/;
const REMOTE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;
const HELPERS = ["paru", "yay"];
const _pkg = n => typeof n === "string" && n.length <= 128 && PKG_RE.test(n);
const _app = n => typeof n === "string" && n.length <= 255 && APP_ID_RE.test(n);

function validTerm(t) { return typeof t === "string" && t.trim().length >= 2 && t.length <= 64 && !/[\r\n]/.test(t); }
function argv(term, aur) { return ["sh", "-c", SEARCH_SH, "sh", String(term).trim(), aur ? "1" : "0"]; }

function _sections(text) {
    const s = {};
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        const m = /^@(pacman|foreign|flatpak|flocal|aur|end)$/.exec(line);
        if (m) { cur = m[1]; s[cur] = s[cur] || []; continue; }
        if (cur) s[cur].push(line);
    }
    return s;
}

function parse(text) {
    const s = _sections(text);
    const r = { pacman: [], flatpak: [], aur: [], flatpakAvailable: !!s.flatpak };
    const pl = s.pacman || [], seen = {};
    for (let i = 0; i < pl.length; i++) {
        const m = /^([^\s/]+)\/(\S+) (\S+)(.*)$/.exec(pl[i]);
        if (!m || !_pkg(m[2])) continue;
        const desc = i + 1 < pl.length && /^\s+/.test(pl[i + 1]) ? pl[++i].trim() : "";
        if (seen[m[2]]) continue;
        seen[m[2]] = true;
        r.pacman.push({ src: "pacman", repo: m[1], name: m[2], version: m[3], desc: desc, installed: /\[installed/.test(m[4]) });
    }
    const flocal = {};
    for (const l of s.flocal || []) if (l.trim()) flocal[l.trim()] = true;
    for (const l of s.flatpak || []) {
        const c = l.split("\t");
        if (c.length < 5 || !_app(c[0])) continue;
        const remote = c[4].split(",")[0].trim();
        if (!REMOTE_RE.test(remote)) continue;
        r.flatpak.push({ src: "flatpak", id: c[0], name: c[1] || c[0], desc: c[2] || "", version: c[3] || "", remote: remote, installed: !!flocal[c[0]] });
    }
    const foreign = {};
    for (const l of s.foreign || []) if (l.trim()) foreign[l.trim()] = true;
    let j = null;
    try { j = JSON.parse((s.aur || []).join("\n").trim() || "null"); } catch (e) { j = null; }
    if (j && j.type === "search" && Array.isArray(j.results))
        r.aur = j.results.filter(x => x && _pkg(x.Name))
            .sort((a, b) => (Number(b.Popularity) || 0) - (Number(a.Popularity) || 0))
            .map(x => ({ src: "aur", name: x.Name, version: String(x.Version || ""), desc: String(x.Description || ""),
                         votes: Number(x.NumVotes) || 0, installed: !!foreign[x.Name] }));
    return r;
}

// one list: an exact name (or Flatpak name) first, then pacman, Flatpak, AUR in their own order; an AUR
// package the repos also have is dropped
function merge(r, term, max) {
    const t = String(term || "").trim().toLowerCase();
    const repo = {};
    for (const p of r.pacman) repo[p.name] = true;
    const all = r.pacman.concat(r.flatpak, r.aur.filter(a => !repo[a.name]));
    const exact = x => String(x.name).toLowerCase() === t;
    return all.filter(exact).concat(all.filter(x => !exact(x))).slice(0, max > 0 ? max : 60);
}

// how to install a row: { inShell: argv } | { terminal: argv } | null
// repo packages a feature needs (5.96.1: Settings' Install buttons): pkexec pacman -S of valid names
// only, null for none / any bad one
function repoInstall(names) {
    return Array.isArray(names) && names.length && names.every(_pkg) ? ["pkexec", "pacman", "-S", "--needed", "--noconfirm", "--", ...names] : null;
}

function install(row, helper) {
    if (!row) return null;
    if (row.src === "pacman" && _pkg(row.name)) return { inShell: repoInstall([row.name]) };
    if (row.src === "flatpak" && _app(row.id) && REMOTE_RE.test(String(row.remote || "")))
        return { inShell: ["flatpak", "install", "-y", "--noninteractive", row.remote, row.id] };
    if (row.src === "aur" && _pkg(row.name) && HELPERS.indexOf(helper) >= 0) return { terminal: [helper, "-S", "--", row.name] };
    return null;
}

if (typeof module !== "undefined") module.exports = { SEARCH_SH, validTerm, argv, parse, merge, install, repoInstall };
