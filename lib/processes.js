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

// ── 6.81: /port and /kill in the launcher ──
// `ss -ltnupH`: listening TCP and bound UDP sockets; the owning process only for the user's own
// (users:(("name",pid=N,fd=M),…) — absent for another user's socket without root)
const SS_ARGV = ["ss", "-ltnupH"];
function parseSs(text) {
    const out = [], seen = new Set();
    for (const line of String(text || "").split("\n")) {
        const f = line.trim().split(/\s+/);
        if (f.length < 6 || !/^(tcp|udp)$/.test(f[0])) continue;
        const m = /^(.*):(\d+)$/.exec(f[4]);
        if (!m) continue;
        const port = Number(m[2]), owners = [];
        const re = /\("([^"]*)",pid=(\d+)/g;
        for (let o; (o = re.exec(f.slice(6).join(" ")));) owners.push({ name: o[1], pid: Number(o[2]) });
        if (!owners.length) owners.push({ name: "", pid: 0 });
        for (const o of owners) {
            const k = f[0] + " " + port + " " + o.pid;
            if (seen.has(k)) continue;
            seen.add(k);
            out.push({ proto: f[0], port, addr: m[1], pid: o.pid, name: o.name });
        }
    }
    return out.sort((a, b) => a.port - b.port || a.pid - b.pid);
}
// "8080" / ":80" → ports starting with it; a word → the process name
function filterPorts(list, term) {
    const t = String(term || "").trim().replace(/^:/, "").toLowerCase();
    if (!t) return list.slice();
    return /^\d+$/.test(t) ? list.filter(x => String(x.port).startsWith(t)) : list.filter(x => x.name.toLowerCase().includes(t));
}

// the user's processes (the uid read by the same command: nothing to wait for)
// (no comm column: a name may have spaces — "Isolated Web Co" — and shift the columns; the name is the
// command line's program instead)
const PS_ARGV = ["sh", "-c", 'exec ps -u "$(id -u)" -o pid=,rss=,args='];
function parsePs(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^\s*(\d+)\s+(\d+)\s+(\S.*)$/.exec(line);
        if (!m) continue;
        const args = m[3].trim();
        out.push({ pid: Number(m[1]), rss: Number(m[2]), name: args.split(" ")[0].split("/").pop(), args });
    }
    return out;
}
// what "/kill <term>" offers: ":port" → the user's processes holding that port; a word → name or command
// line containing it. Never the shell or a process the session needs.
function killTargets(ps, ss, term, shellPid) {
    const t = String(term || "").trim().toLowerCase();
    if (!t) return [];
    let hit;
    if (/^:\d+$/.test(t)) {
        const pids = new Set((ss || []).filter(x => x.port === Number(t.slice(1)) && x.pid).map(x => x.pid));
        hit = p => pids.has(p.pid);
    } else hit = p => p.name.toLowerCase().includes(t) || p.args.toLowerCase().includes(t);
    return (ps || []).filter(p => hit(p) && p.pid > 1 && p.pid !== shellPid && !protectedProc(p));
}
function killAllArgv(pids, force, list, shellPid) {
    const ok = (Array.isArray(pids) ? pids : []).filter(pid => _target(pid, list, shellPid));
    return ok.length ? ["kill", force ? "-KILL" : "-TERM", "--"].concat(ok.map(String)) : null;
}
function memText(kib) {
    const k = Number(kib) || 0;
    return k >= 1048576 ? (k / 1048576).toFixed(1) + " GB" : k >= 1024 ? Math.round(k / 1024) + " MB" : k + " KB";
}

if (typeof module !== "undefined") module.exports = { topArgv, parse, killArgv, protectedProc, signalArgv, niceChoices, reniceArgv, shown,
    SS_ARGV, parseSs, filterPorts, PS_ARGV, parsePs, killTargets, killAllArgv, memText };
