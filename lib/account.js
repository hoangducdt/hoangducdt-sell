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

function passwdArgv() { return ["passwd"]; }
function chfnArgv(name) { return nameOk(name) ? ["chfn", "-f", name.trim()] : null; }
function chshArgv(path, list) { return (list || []).some(s => s.path === path) ? ["chsh", "-s", path] : null; }

if (typeof module !== "undefined") module.exports = { parsePasswd, shells, nameOk, passwdArgv, chfnArgv, chshArgv };
