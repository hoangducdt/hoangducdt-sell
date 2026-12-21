const HELPER = "/usr/lib/hoangducdt/autologin";
const CONF = "/etc/sddm.conf.d/zz-hoangducdt-autologin.conf";
const SESSIONS = "/usr/share/wayland-sessions";

function parsePasswd(line) {
    const f = String(line || "").trim().split(":");
    if (f.length < 7 || !f[0]) return { user: "", name: "", shell: "" };
    return { user: f[0], name: f[4].split(",")[0], shell: f[6] };
}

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
    const cur = String(current || "");
    if (cur && !out.some(s => s.path === cur)) {
        const same = out.find(s => s.name === cur.slice(cur.lastIndexOf("/") + 1));
        if (same) same.path = cur;
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

function nameOk(n) { const s = String(n ?? ""); return s.trim() !== "" && s.length <= 64 && !/[:,=\x00-\x1f\x7f]/.test(s); }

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
function sessions(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => /^[A-Za-z0-9._-]+\.desktop$/.test(l)).sort();
}

function passwdArgv() { return ["passwd"]; }
function chfnArgv(name) { return nameOk(name) ? ["chfn", "-f", name.trim()] : null; }
function chshArgv(path, list) { return (list || []).some(s => s.path === path) ? ["chsh", "-s", path] : null; }
function autologinArgv(session, list) {
    if (session === "") return ["pkexec", HELPER, "clear"];
    return (list || []).indexOf(session) >= 0 ? ["pkexec", HELPER, "set", session] : null;
}

if (typeof module !== "undefined") module.exports = { HELPER, CONF, SESSIONS, parsePasswd, shells, nameOk, autologin, sessions, passwdArgv, chfnArgv, chshArgv, autologinArgv };
