// 6.157.6: the account in Settings → Màn đăng nhập → "Tài khoản": the password, the display name, the login
// shell — each through the system's own tool in a terminal (passwd, chfn, chsh: they ask the password
// themselves, nothing of ours runs as root) — and SDDM's automatic login, through the root helper
// scripts/autologin.sh (/usr/lib/hoangducdt/autologin, pkexec; only for the person asking).
// services/Account.qml; docs/6.157.6-account.md.

const HELPER = "/usr/lib/hoangducdt/autologin";
const CONF = "/etc/sddm.conf.d/zz-hoangducdt-autologin.conf";   // the helper's file (the same name there)
const SESSIONS = "/usr/share/wayland-sessions";

// "name:x:1000:1000:Full Name,room,...:/home/name:/usr/bin/fish" → { user, name, shell }
function parsePasswd(line) {
    const f = String(line || "").trim().split(":");
    if (f.length < 7 || !f[0]) return { user: "", name: "", shell: "" };
    return { user: f[0], name: f[4].split(",")[0], shell: f[6] };
}

// the shells to pick from: /etc/shells, the ones a person logs in with (no rbash, git-shell, nologin…),
// one path each (/bin/x when /usr/bin/x is there too: the same file on Arch) — label = its name
const NOT_LOGIN = /(^|\/)(sh|rbash|git-shell|nologin|false|systemd-home-fallback-shell)$/;
function shells(text, current) {
    const seen = {}, out = [];
    const lines = String(text || "").split("\n").map(l => l.trim()).filter(l => l.charAt(0) === "/" && !NOT_LOGIN.test(l));
    for (const p of lines.sort((a, b) => (a.indexOf("/usr/") === 0 ? 0 : 1) - (b.indexOf("/usr/") === 0 ? 0 : 1))) {
        const name = p.slice(p.lastIndexOf("/") + 1);
        if (seen[name]) continue;
        seen[name] = true;
        out.push({ path: p, name });
    }
    // the shell in use stays choosable (selected) even when listed under its other path
    const cur = String(current || "");
    if (cur && !out.some(s => s.path === cur)) {
        const same = out.find(s => s.name === cur.slice(cur.lastIndexOf("/") + 1));
        if (same) same.path = cur;
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

// a display name chfn takes: no ":" "," "=" or control characters, ≤ 64
function nameOk(n) { const s = String(n ?? ""); return s.trim() !== "" && s.length <= 64 && !/[:,=\x00-\x1f\x7f]/.test(s); }

// SDDM's config, read in its order (/etc/sddm.conf.d/* by name, then /etc/sddm.conf — later wins; sections
// printed as "@@FILE <path>" before each) → { user, session, from, ours } of [Autologin]; ours = our file sets it
function autologin(text) {
    let file = "", sec = "", user = "", session = "", from = "";
    for (const raw of String(text || "").split("\n")) {
        const line = raw.trim();
        const f = /^@@FILE (.*)$/.exec(line);
        if (f) { file = f[1]; sec = ""; continue; }
        const s = /^\[(.*)\]$/.exec(line);
        if (s) { sec = s[1]; continue; }
        const kv = /^([A-Za-z]+)\s*=\s*(.*)$/.exec(line);
        if (!kv || sec !== "Autologin") continue;
        if (kv[1] === "User") { user = kv[2].trim(); from = file; }
        if (kv[1] === "Session") session = kv[2].trim();
    }
    return { user, session, from, ours: user !== "" && from === CONF };
}
// the sessions to log into: the .desktop names in wayland-sessions (ls output) → ["niri.desktop", …]
function sessions(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => /^[A-Za-z0-9._-]+\.desktop$/.test(l)).sort();
}

// ── what runs ──
function passwdArgv() { return ["passwd"]; }
function chfnArgv(name) { return nameOk(name) ? ["chfn", "-f", name.trim()] : null; }
function chshArgv(path, list) { return (list || []).some(s => s.path === path) ? ["chsh", "-s", path] : null; }
// on (the session to start) / off — the helper takes the person from pkexec, never an argument
function autologinArgv(session, list) {
    if (session === "") return ["pkexec", HELPER, "clear"];
    return (list || []).indexOf(session) >= 0 ? ["pkexec", HELPER, "set", session] : null;
}

if (typeof module !== "undefined") module.exports = { HELPER, CONF, SESSIONS, parsePasswd, shells, nameOk, autologin, sessions, passwdArgv, chfnArgv, chshArgv, autologinArgv };
