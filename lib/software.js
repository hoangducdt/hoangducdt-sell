// 6.33: installed software (Settings → Hệ thống → Phần mềm). services/Software.qml runs LIST_SH when the tab
// opens and hands its output to parse(): the explicitly installed pacman packages (AUR ones marked), the
// Flatpak apps and the Flatpak apps with an update. Flatpak updates / removals run inside the shell with a
// live log (flatpak asks polkit itself for a system install: the shell's own agent shows the prompt). A
// pacman package is removed in a terminal (sudo asks there): the shell never runs pacman as root itself.

const LIST_SH = 'echo "@pacman"; pacman -Qe 2>/dev/null; echo "@foreign"; pacman -Qmq 2>/dev/null; '
    + 'if command -v flatpak >/dev/null 2>&1; then echo "@flatpak"; '
    + 'flatpak list --app --columns=application,name,version,installation 2>/dev/null; '
    + 'echo "@fupdates"; timeout 20 flatpak remote-ls --updates --app --columns=application 2>/dev/null; fi; echo "@end"';

const PKG_RE = /^[A-Za-z0-9@_+][A-Za-z0-9@._+-]*$/;
const APP_ID_RE = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){2,}$/;
const INSTALL_RE = /^[A-Za-z0-9_-]{1,64}$/;

function validPkg(name) { return typeof name === "string" && name.length <= 128 && PKG_RE.test(name); }
function validAppId(id) { return typeof id === "string" && id.length <= 255 && APP_ID_RE.test(id); }

function parse(text) {
    const r = { pacman: [], flatpak: [], flatpakAvailable: false, updates: [] };
    const foreign = {};
    let part = "";
    for (const raw of String(text || "").split("\n")) {
        const line = raw.replace(/\r$/, "");
        if (/^@(pacman|foreign|flatpak|fupdates|end)$/.test(line)) {
            part = line.slice(1);
            if (part === "flatpak") r.flatpakAvailable = true;
            continue;
        }
        if (!line.trim()) continue;
        if (part === "pacman") {
            const m = /^(\S+) (\S+)$/.exec(line);
            if (m && validPkg(m[1])) r.pacman.push({ name: m[1], version: m[2], aur: false });
        } else if (part === "foreign") {
            if (validPkg(line.trim())) foreign[line.trim()] = true;
        } else if (part === "flatpak") {
            const c = line.split("\t");
            if (c.length >= 2 && validAppId(c[0]))
                r.flatpak.push({ id: c[0], name: c[1] || c[0], version: c[2] || "", installation: c[3] || "system" });
        } else if (part === "fupdates") {
            const id = line.trim();
            if (validAppId(id) && r.updates.indexOf(id) < 0) r.updates.push(id);
        }
    }
    for (const p of r.pacman) p.aur = foreign[p.name] === true;
    r.pacman.sort((a, b) => a.name.localeCompare(b.name));
    r.flatpak.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    // only the installed apps count as updates (remote-ls also lists runtimes' apps not installed here)
    r.updates = r.updates.filter(id => r.flatpak.some(a => a.id === id));
    return r;
}

// the list shown: name / id contains the query (case ignored), at most `max`
function filter(list, query, max) {
    const q = String(query || "").trim().toLowerCase();
    const all = (list || []).filter(p => !q || [p.name, p.id].some(s => s && String(s).toLowerCase().indexOf(q) >= 0));
    return { items: all.slice(0, max), more: Math.max(0, all.length - max) };
}

function _installArg(installation) {
    if (installation === "user") return "--user";
    if (installation === "system" || !installation) return "--system";
    if (!INSTALL_RE.test(installation)) throw new Error("bad flatpak installation: " + installation);
    return "--installation=" + installation;
}
// every Flatpak app and runtime with an update (user and system installs)
function flatpakUpdateArgv() { return ["flatpak", "update", "-y", "--noninteractive"]; }
function flatpakRemoveArgv(id, installation) {
    if (!validAppId(id)) throw new Error("bad flatpak app id: " + id);
    return ["flatpak", "uninstall", "-y", "--noninteractive", _installArg(installation), "--", id];
}
// -Rns: the package, the dependencies nothing else needs, and its saved config files
function pacmanRemoveArgv(name) {
    if (!validPkg(name)) throw new Error("bad package name: " + name);
    return ["sudo", "pacman", "-Rns", "--", name];
}

// The live log: one line from the process at a time. A progress bar redraws itself with "\r" — only the
// text after the last one is kept; colour codes are dropped. Holds the last `max` lines.
const ANSI_RE = /\x1b\[[0-9;?]*[A-Za-z]/g;
function logAppend(lines, line, max) {
    const segs = String(line || "").replace(ANSI_RE, "").split("\r").filter(s => s.trim() !== "");
    const text = segs.length ? segs[segs.length - 1].replace(/\s+$/, "") : "";
    if (!text) return lines;
    const out = (lines || []).concat([text]);
    return out.length > max ? out.slice(out.length - max) : out;
}

if (typeof module !== "undefined") module.exports = { LIST_SH, parse, filter, validPkg, validAppId, flatpakUpdateArgv, flatpakRemoveArgv, pacmanRemoveArgv, logAppend };
