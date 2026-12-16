// The user's busiest processes (Dashboard → Hiệu năng) and stopping one.
// `top` (two samples a second apart: the second has the CPU use of that second, while ps's %cpu is
// the average since the process started) in the C locale; only the user's own processes. Run only
// while the list is on screen (modules/dashboard/PerfView.qml).

function topArgv(user) {
    return ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "1", "-u", String(user), "-o", "%CPU", "-w", "512"];
}

const UNIT = { "": 1024, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
function _bytes(s) {
    const m = /^([\d.]+)([kmgt]?)$/i.exec(s);
    return m ? Math.round(parseFloat(m[1]) * UNIT[m[2].toLowerCase()]) : 0;
}

// the last sample's rows: PID USER PR NI VIRT RES SHR S %CPU %MEM TIME+ COMMAND (COMMAND may have spaces)
function parse(text) {
    const lines = String(text || "").split("\n");
    let start = -1;
    for (let i = 0; i < lines.length; i++) if (/^\s*PID\s+USER\b/.test(lines[i])) start = i + 1;
    if (start < 0) return [];
    const out = [];
    for (const line of lines.slice(start)) {
        const f = line.trim().split(/\s+/);
        if (f.length < 12 || !/^\d+$/.test(f[0])) continue;
        const name = f.slice(11).join(" ");
        if (name === "top") continue;
        out.push({ pid: Number(f[0]), name, cpu: parseFloat(f[8]) || 0, mem: _bytes(f[5]), state: f[7], nice: parseInt(f[3], 10) || 0 });
    }
    return out;
}

// stopping these ends the whole session
const PROTECTED = /^(niri|systemd|dbus-broker|dbus-broker-launch|dbus-daemon)$/;
function protectedProc(p) { return PROTECTED.test(p && p.name || ""); }

// a PID that may be signalled: of the list just read (the user's own), never the shell or the session's own
function _target(pid, list, shellPid) {
    if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 1 || pid === shellPid) return null;
    const p = (list || []).find(x => x.pid === pid);
    return p && !protectedProc(p) ? p : null;
}
// 6.64: pause (SIGSTOP) / resume (SIGCONT) a process — the row's right-click actions
function signalArgv(pid, sig, list, shellPid) {
    if (sig !== "STOP" && sig !== "CONT") return null;
    return _target(pid, list, shellPid) ? ["kill", "-" + sig, String(pid)] : null;
}
// the rows shown: the n busiest, then the paused ones further down (0 % CPU: they'd drop out of sight
// and could not be resumed)
function shown(all, n) {
    const l = Array.isArray(all) ? all : [];
    return l.slice(0, n).concat(l.slice(n).filter(p => p.state === "T"));
}
// 6.64: renice. Without root a user can only raise a process's nice (lower its priority): the choices
// from its nice now up
const NICES = [0, 5, 10, 19];
function niceChoices(cur) {
    const n = Number(cur) || 0;
    return [n].concat(NICES.filter(v => v > n));
}
function reniceArgv(pid, nice, list, shellPid) {
    const p = _target(pid, list, shellPid);
    if (!p || !Number.isInteger(nice) || nice > 19 || nice < (p.nice || 0)) return null;
    return ["renice", "-n", String(nice), "-p", String(pid)];
}

// SIGTERM (or SIGKILL when `force`), only for a PID of the list just read (the user's own), never the
// shell (shellPid) or a process the session needs; argv, nothing goes through a shell. null = refused.
function killArgv(pid, force, list, shellPid) {
    if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 1 || pid === shellPid) return null;
    const p = (list || []).find(x => x.pid === pid);
    if (!p || protectedProc(p)) return null;
    return ["kill", force ? "-KILL" : "-TERM", String(pid)];
}

if (typeof module !== "undefined") module.exports = { topArgv, parse, killArgv, protectedProc, signalArgv, niceChoices, reniceArgv, shown };
