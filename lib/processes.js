function topArgv(user, allUsers) {
    const base = ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "1"];
    if (!allUsers && user) base.push("-u", String(user));
    return base.concat(["-o", "%CPU", "-w", "512"]);
}

const UNIT = { "": 1024, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
function _bytes(s) {
    const m = /^([\d.]+)([kmgt]?)$/i.exec(s);
    return m ? Math.round(parseFloat(m[1]) * UNIT[m[2].toLowerCase()]) : 0;
}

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
        out.push({ pid: Number(f[0]), name, cpu: parseFloat(f[8]) || 0, mem: _bytes(f[5]), shared: _bytes(f[6]), state: f[7], nice: parseInt(f[3], 10) || 0 });
    }
    return out;
}

const STAT_SH = "cat /proc/[0-9]*/stat 2>/dev/null; ";
function stats(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const m = /^(\d+) \(.*\) (\S.*)$/.exec(line);
        if (!m) continue;
        const f = m[2].split(" ");
        if (f.length > 19) out[m[1]] = { parent: Number(f[1]), start: Number(f[19]) };
    }
    return out;
}
function _started(list, stat) {
    for (const p of list) if (stat[p.pid]) p.start = stat[p.pid].start;
    return list;
}
const GUARD_PY = `import os, signal, sys
what, failed = sys.argv[1], 0
for a in sys.argv[2:]:
    pid, start = map(int, a.split(":"))
    try:
        held = os.pidfd_open(pid)
        with open(f"/proc/{pid}/stat", "rb") as f:
            now = int(f.read().rpartition(b") ")[2].split()[19])
        if now != start:
            continue
        if what.isdigit():
            os.setpriority(os.PRIO_PROCESS, pid, int(what))
        else:
            signal.pidfd_send_signal(held, signal.Signals["SIG" + what])
    except (ProcessLookupError, FileNotFoundError):
        pass
    except OSError as e:
        failed = 1
        print(f"{pid}: {e.strerror}", file=sys.stderr)
sys.exit(failed)`;
function mark(p) { return p.pid + ":" + p.start; }
function _guarded(cmd, procs) { return ["sh", "-c", 'exec python3 -I -c "$@"', "sh", GUARD_PY, cmd].concat(procs.map(mark)); }

function sampleArgv(user, more, allUsers) {
    return ["sh", "-c", STAT_SH + 'echo "#top"; "$@"; echo; ' + (more || ":"), "sh"].concat(topArgv(user, allUsers));
}
function sample(text) {
    const s = String(text || ""), i = s.indexOf("#top\n"), rest = i < 0 ? "" : s.slice(i + 5);
    const jGpu = rest.indexOf("\n#gpu ");
    const jPio = rest.indexOf("\n#pio\n");
    const jSs = rest.indexOf("\n#ssio\n");
    const cut = [jGpu, jPio, jSs].filter(x => x >= 0).sort((a, b) => a - b)[0];
    const topPart = cut === undefined ? rest : rest.slice(0, cut);
    const stat = stats(i < 0 ? "" : s.slice(0, i)), parent = {};
    for (const pid in stat) parent[pid] = stat[pid].parent;
    const gpuEnd = [jPio, jSs].filter(x => x > jGpu).sort((a, b) => a - b)[0];
    const gpu = jGpu < 0 ? "" : (gpuEnd === undefined ? rest.slice(jGpu + 1) : rest.slice(jGpu + 1, gpuEnd));
    return { list: _started(parse(topPart), stat), parent, gpu };
}
function sampleIo(text) {
    const s = String(text || "");
    const jPio = s.indexOf("\n#pio\n");
    const jSs = s.indexOf("\n#ssio\n");
    const pio = jPio < 0 ? "" : (jSs > jPio ? s.slice(jPio + 6, jSs) : s.slice(jPio + 6));
    const ssio = jSs < 0 ? "" : s.slice(jSs + 7);
    return { pio, ssio };
}

const PROTECTED = /^(niri|systemd|dbus-broker|dbus-broker-launch|dbus-daemon)$/;
function protectedProc(p) { return PROTECTED.test(p && p.name || ""); }

function _target(pid, list, shellPid) {
    if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 1 || pid === shellPid) return null;
    const p = (list || []).find(x => x.pid === pid);
    return p && p.start > 0 && !protectedProc(p) ? p : null;
}
function signalArgv(pid, sig, list, shellPid) {
    if (sig !== "STOP" && sig !== "CONT") return null;
    const p = _target(pid, list, shellPid);
    return p ? _guarded(sig, [p]) : null;
}
function shown(all, n) {
    const l = Array.isArray(all) ? all : [];
    return l.slice(0, n).concat(l.slice(n).filter(p => p.state === "T"));
}
const HOSTS = /^(niri|systemd|qs|quickshell|(ba|da|fi|z|k|tc)?sh|nu|kitty|foot|footclient|alacritty|ghostty|wezterm(-gui|-mux-ser)?|konsole|gnome-terminal-|ptyxis(-agent)?|xterm|tmux: server|screen|login|timeout|setsid|dbus-run-sessio|sshd(-session)?)$/;
function withGpu(list, table) {
    return (list || []).map(p => Object.assign({}, p, (table || {})[p.pid] || { gpu: null, vram: null }));
}
function withIo(list, ioTable, netTable) {
    const io = ioTable || {};
    const net = netTable || {};
    return (list || []).map(p => Object.assign({}, p, {
        io: Object.prototype.hasOwnProperty.call(io, p.pid) ? io[p.pid] : null,
        net: Object.prototype.hasOwnProperty.call(net, p.pid) ? net[p.pid] : null
    }));
}
function filterRows(rows, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return Array.isArray(rows) ? rows : [];
    return (rows || []).filter(r =>
        String(r.name || "").toLowerCase().includes(q)
        || String(r.pid || "").includes(q)
        || (Array.isArray(r.members) && r.members.some(m => String(m.name || "").toLowerCase().includes(q) || String(m.pid || "").includes(q)))
    );
}
function rootOf(pid, byPid, parent) {
    const seen = {};
    let at = pid;
    while (!seen[at]) {
        seen[at] = true;
        const up = byPid[parent[at]];
        if (!up || HOSTS.test(up.name)) return at;
        at = up.pid;
    }
    return pid;
}
const _sum = (l, k) => l.reduce((a, p) => p[k] === null || p[k] === undefined ? a : (a ?? 0) + p[k], null);
function byApp(list, parent) {
    const byPid = {}, apps = {};
    for (const p of list) byPid[p.pid] = p;
    for (const p of list) {
        const root = byPid[rootOf(p.pid, byPid, parent || {})];
        const a = apps[root.pid] || (apps[root.pid] = { root, members: [] });
        a.members.push(p);
    }
    const names = {};
    for (const a of Object.values(apps)) names["=" + a.root.name] = (names["=" + a.root.name] || 0) + 1;
    return Object.values(apps).map(a => {
        const own = a.members.reduce((n, p) => n + Math.max(0, p.mem - (p.shared || 0)), 0);
        const common = a.members.reduce((n, p) => Math.max(n, Math.min(p.mem, p.shared || 0)), 0);
        const gpu = _sum(a.members, "gpu");
        return { key: "app:" + a.root.pid, name: a.root.name, pid: a.root.pid, twin: names["=" + a.root.name] > 1, roots: [a.root.pid], marks: [mark(a.root)], members: a.members,
                 cpu: Math.round(_sum(a.members, "cpu") * 10) / 10, mem: own + common, gpu: gpu === null ? null : Math.min(100, Math.round(gpu * 10) / 10), vram: _sum(a.members, "vram"),
                 io: _sum(a.members, "io"), net: _sum(a.members, "net"),
                 state: a.members.every(p => p.state === "T") ? "T" : "", nice: Math.min.apply(null, a.members.map(p => p.nice)) };
    });
}
function alone(list) {
    return (list || []).map(p => Object.assign({ key: "pid:" + p.pid, roots: [p.pid], marks: [mark(p)], members: [p] }, p));
}
function asTree(list, parent, sortBy) {
    const items = alone(list);
    const byPid = {};
    for (const r of items) byPid[r.pid] = r;
    const kids = {};
    const roots = [];
    const pmap = parent || {};
    for (const r of items) {
        const up = pmap[r.pid];
        if (up && up !== r.pid && byPid[up]) {
            if (!kids[up]) kids[up] = [];
            kids[up].push(r);
        } else {
            roots.push(r);
        }
    }
    const out = [];
    const seen = new Set();
    function visit(node, depth) {
        if (seen.has(node.pid)) return;
        seen.add(node.pid);
        out.push(Object.assign({ depth }, node));
        const ch = kids[node.pid];
        if (ch && ch.length) {
            for (const c of sorted(ch, sortBy)) visit(c, depth + 1);
        }
    }
    for (const r of sorted(roots, sortBy)) visit(r, 0);
    for (const r of sorted(items, sortBy)) if (!seen.has(r.pid)) visit(r, 0);
    return out;
}
const SORTS = ["cpu", "mem", "gpu", "vram", "io", "net"];
function sorted(rows, by) {
    const k = SORTS.includes(by) ? by : "cpu", v = r => r[k] ?? -1;
    return rows.slice().sort((a, b) => v(b) - v(a) || b.cpu - a.cpu || b.mem - a.mem || a.pid - b.pid);
}
function stopArgv(row, force, list, shellPid) {
    return killAllArgv(Array.from(force ? row.members : row.roots, p => force ? p.pid : p), force, list, shellPid);
}
function stoppable(row, shellPid) { return row.members.some(p => p.pid !== shellPid && !protectedProc(p)); }

const NICES = [0, 5, 10, 19];
function niceChoices(cur) {
    const n = Number(cur) || 0;
    return [n].concat(NICES.filter(v => v > n));
}
function reniceArgv(pid, nice, list, shellPid) {
    const p = _target(pid, list, shellPid);
    if (!p || !Number.isInteger(nice) || nice > 19 || nice < (p.nice || 0)) return null;
    return _guarded(String(nice), [p]);
}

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
function filterPorts(list, term) {
    const t = String(term || "").trim().replace(/^:/, "").toLowerCase();
    if (!t) return list.slice();
    return /^\d+$/.test(t) ? list.filter(x => String(x.port).startsWith(t)) : list.filter(x => x.name.toLowerCase().includes(t));
}

const PS_ARGV = ["sh", "-c", STAT_SH + 'echo "#ps"; exec ps -u "$(id -u)" -o pid=,rss=,args='];
function parsePs(text) {
    const out = [], s = String(text || ""), i = s.indexOf("#ps\n");
    for (const line of s.slice(i < 0 ? s.length : i + 4).split("\n")) {
        const m = /^\s*(\d+)\s+(\d+)\s+(\S.*)$/.exec(line);
        if (!m) continue;
        const args = m[3].trim();
        out.push({ pid: Number(m[1]), rss: Number(m[2]), name: args.split(" ")[0].split("/").pop(), args });
    }
    return _started(out, stats(s.slice(0, Math.max(0, i))));
}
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
    const ok = (Array.isArray(pids) ? pids : []).map(pid => _target(pid, list, shellPid)).filter(p => p);
    return ok.length ? _guarded(force ? "KILL" : "TERM", ok) : null;
}
function memText(kib) {
    const k = Number(kib) || 0;
    return k >= 1048576 ? (k / 1048576).toFixed(1) + " GB" : k >= 1024 ? Math.round(k / 1024) + " MB" : k + " KB";
}

if (typeof module !== "undefined") module.exports = { sampleArgv, sample, sampleIo, withGpu, withIo, filterRows, byApp, alone, asTree, SORTS, sorted, stopArgv, stoppable, topArgv, parse, protectedProc, stats, mark, GUARD_PY, signalArgv, niceChoices, reniceArgv, shown,
    SS_ARGV, parseSs, filterPorts, PS_ARGV, parsePs, killTargets, killAllArgv, memText };
