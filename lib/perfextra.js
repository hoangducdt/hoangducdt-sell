const PHYS_DISK = /^(nvme\d+n\d+|sd[a-z]+|vd[a-z]+|mmcblk\d+|xvd[a-z]+)$/;
const UNIT_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9@._:-]|\\x[0-9a-fA-F]{2})*\.service$/;
const SVC_ACTIONS = new Set(["start", "stop", "restart", "enable", "disable"]);

function isTemplateUnit(unit) { return /@\.service$/.test(String(unit || "")); }

function parseCores(statText) {
    const out = {};
    for (const line of String(statText || "").split("\n")) {
        const m = /^cpu(\d+)\s+(.+)$/.exec(line.trim());
        if (!m) continue;
        const f = m[2].trim().split(/\s+/).map(Number);
        if (f.length < 4 || f.some(isNaN)) continue;
        const idle = f[3] + (f[4] || 0);
        const total = f.reduce((a, b) => a + b, 0);
        out[Number(m[1])] = { idle, total };
    }
    return out;
}

function coreUsages(prev, cur) {
    const ids = Object.keys(cur || {}).map(Number).sort((a, b) => a - b);
    return ids.map(id => {
        const a = prev && prev[id];
        const b = cur[id];
        if (!a || !b) return { id, pct: 0 };
        const dt = b.total - a.total;
        const pct = dt > 0 ? Math.max(0, Math.min(100, (1 - (b.idle - a.idle) / dt) * 100)) : 0;
        return { id, pct: Math.round(pct * 10) / 10 };
    });
}

function parseDiskStats(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const f = line.trim().split(/\s+/);
        if (f.length < 14) continue;
        const name = f[2];
        if (!PHYS_DISK.test(name)) continue;
        out[name] = {
            readSectors: Number(f[5]) || 0,
            writeSectors: Number(f[9]) || 0,
            ioMs: Number(f[12]) || 0
        };
    }
    return out;
}

function diskRates(prev, cur, dtSec) {
    const dt = Number(dtSec) || 0;
    const names = Object.keys(cur || {}).sort();
    return names.map(name => {
        const a = prev && prev[name];
        const b = cur[name];
        if (!a || !b || !(dt > 0)) return { name, readBps: 0, writeBps: 0, busyPct: 0 };
        const r = Math.max(0, b.readSectors - a.readSectors) * 512 / dt;
        const w = Math.max(0, b.writeSectors - a.writeSectors) * 512 / dt;
        const busy = Math.max(0, Math.min(100, (b.ioMs - a.ioMs) / (dt * 10)));
        return { name, readBps: Math.round(r), writeBps: Math.round(w), busyPct: Math.round(busy) };
    });
}

function parseProcIo(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const m = /^(\d+)\s+(\d+)\s+(\d+)$/.exec(line.trim());
        if (!m) continue;
        out[Number(m[1])] = { read: Number(m[2]), write: Number(m[3]) };
    }
    return out;
}

function procIoRates(prev, cur, dtSec) {
    const dt = Number(dtSec) || 0;
    const out = {};
    if (!prev || !cur || !(dt > 0)) return out;
    for (const k of Object.keys(cur)) {
        const a = prev[k];
        const b = cur[k];
        if (!a || !b) continue;
        const bps = Math.round((Math.max(0, b.read - a.read) + Math.max(0, b.write - a.write)) / dt);
        out[k] = bps;
    }
    return out;
}

function parseSsNet(text) {
    const out = {};
    let curPids = [];
    for (const line of String(text || "").split("\n")) {
        if (/^(tcp|udp)\s/.test(line.trim())) {
            curPids = [];
            const re = /pid=(\d+)/g;
            for (let m; (m = re.exec(line));) curPids.push(Number(m[1]));
        } else if (curPids.length) {
            const sent = /bytes_acked:(\d+)/.exec(line);
            const recv = /bytes_received:(\d+)/.exec(line);
            const total = (sent ? Number(sent[1]) : 0) + (recv ? Number(recv[1]) : 0);
            if (total > 0) {
                for (const pid of curPids) out[pid] = (out[pid] || 0) + total;
            }
            curPids = [];
        }
    }
    return out;
}

function procNetRates(prev, cur, dtSec) {
    const dt = Number(dtSec) || 0;
    const out = {};
    if (!prev || !cur || !(dt > 0)) return out;
    for (const k of Object.keys(cur)) {
        const a = prev[k];
        const b = cur[k];
        if (a === undefined || b === undefined) continue;
        out[k] = Math.round(Math.max(0, b - a) / dt);
    }
    return out;
}

function parseCpuInfo(lscpuText) {
    const kv = {};
    for (const line of String(lscpuText || "").split("\n")) {
        const i = line.indexOf(":");
        if (i <= 0) continue;
        kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return {
        model: kv["Model name"] || "",
        cpus: kv["CPU(s)"] || "",
        cores: kv["Core(s) per socket"] || "",
        threads: kv["Thread(s) per core"] || "",
        maxMhz: kv["CPU max MHz"] || "",
        curMhz: kv["CPU MHz"] || kv["CPU scaling MHz"] || "",
        virt: kv["Virtualization"] || "",
        l1: kv["L1d cache"] || "",
        l2: kv["L2 cache"] || "",
        l3: kv["L3 cache"] || ""
    };
}

function parseMemExtra(meminfoText) {
    const get = k => {
        const m = String(meminfoText || "").match(new RegExp("^" + k + ":\\s+(\\d+)", "m"));
        return m ? parseInt(m[1], 10) * 1024 : 0;
    };
    return {
        cached: get("Cached"),
        buffers: get("Buffers"),
        available: get("MemAvailable"),
        swapTotal: get("SwapTotal"),
        swapFree: get("SwapFree")
    };
}

function parseUptime(uptimeText, loadText) {
    const secs = Math.floor(parseFloat(String(uptimeText || "").trim().split(/\s+/)[0]) || 0);
    const d = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const parts = [];
    if (d > 0) parts.push(d + "d");
    if (h > 0 || d > 0) parts.push(h + "h");
    parts.push(m + "m");
    const load = String(loadText || "").trim().split(/\s+/).slice(0, 3).join(", ");
    return { uptime: parts.join(" "), load };
}

function parseGpuExtra(nvLine) {
    const p = String(nvLine || "").trim().split(",").map(s => s.trim());
    if (p.length < 7 || !p[0]) return null;
    const num = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
    return {
        name: p[0],
        driver: p[1] || "",
        pcie: p[2] && p[3] ? ("PCIe Gen" + p[2] + " x" + p[3]) : "",
        fanPct: num(p[4]),
        encPct: num(p[5]),
        decPct: num(p[6])
    };
}

function parseNetInfo(ipJson, speedsText) {
    const speeds = {};
    for (const line of String(speedsText || "").split("\n")) {
        const m = /^(\S+)\s+(\d+)$/.exec(line.trim());
        if (m) speeds[m[1]] = Number(m[2]);
    }
    let arr;
    try { arr = JSON.parse(ipJson || ""); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const it of arr) {
        if (!it || !it.ifname || it.ifname === "lo") continue;
        const addrs = (it.addr_info || []).filter(a => a && a.local && (a.family === "inet" || a.family === "inet6"))
            .map(a => a.local + "/" + a.prefixlen);
        out.push({
            name: it.ifname,
            state: it.operstate || "",
            mac: it.address || "",
            speedMbps: speeds[it.ifname] || 0,
            addrs: addrs.slice(0, 2)
        });
    }
    return out;
}

const HW_MARKS = ["#stat", "#diskstats", "#meminfo", "#uptime", "#loadavg", "#cpu", "#gpu", "#net", "#netspeed"];

function hwSnapshotArgv() {
    const script = [
        'printf "#stat\\n"; cat /proc/stat 2>/dev/null',
        'printf "\\n#diskstats\\n"; cat /proc/diskstats 2>/dev/null',
        'printf "\\n#meminfo\\n"; cat /proc/meminfo 2>/dev/null',
        'printf "\\n#uptime\\n"; cat /proc/uptime 2>/dev/null',
        'printf "\\n#loadavg\\n"; cat /proc/loadavg 2>/dev/null',
        'printf "\\n#cpu\\n"; LC_ALL=C lscpu 2>/dev/null',
        'printf "\\n#gpu\\n"; nvidia-smi --query-gpu=name,driver_version,pcie.link.gen.current,pcie.link.width.current,fan.speed,utilization.encoder,utilization.decoder --format=csv,noheader,nounits 2>/dev/null | head -n1',
        'printf "\\n#net\\n"; ip -j addr 2>/dev/null || printf "[]"',
        'printf "\\n#netspeed\\n"; for d in /sys/class/net/*; do n=${d##*/}; s=$(cat "$d/speed" 2>/dev/null); [ -n "$s" ] && printf "%s %s\\n" "$n" "$s"; done'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseHwSnapshot(text) {
    const s = String(text || "");
    const out = {};
    const keys = ["stat", "diskstats", "meminfo", "uptime", "loadavg", "cpu", "gpu", "net", "netspeed"];
    for (let i = 0; i < HW_MARKS.length; i++) {
        const mark = HW_MARKS[i] + "\n";
        const start = s.indexOf(mark);
        if (start < 0) { out[keys[i]] = ""; continue; }
        const from = start + mark.length;
        const next = i + 1 < HW_MARKS.length ? s.indexOf("\n" + HW_MARKS[i + 1] + "\n", from) : -1;
        out[keys[i]] = (next < 0 ? s.slice(from) : s.slice(from, next)).trim();
    }
    return out;
}

const PROC_EXTRA_SH = 'echo "#pio"; for f in /proc/[0-9]*/io; do p=${f#/proc/}; p=${p%/io}; r=""; w=""; while read -r k v; do case "$k" in read_bytes:) r=$v;; write_bytes:) w=$v;; esac; done < "$f" 2>/dev/null; [ -n "$r" ] && printf "%s %s %s\\n" "$p" "$r" "${w:-0}"; done; echo "#ssio"; ss -tinupH 2>/dev/null';

function servicesArgv(scope) {
    const flag = scope === "user" ? "--user" : "--system";
    const script = [
        'printf "#units\\n"; systemctl ' + flag + ' list-units --type=service --all --no-pager --no-legend --plain 2>/dev/null',
        'printf "\\n#files\\n"; systemctl ' + flag + ' list-unit-files --type=service --no-pager --no-legend --plain 2>/dev/null'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseServices(text, scope) {
    const sc = scope === "user" ? "user" : "system";
    const s = String(text || "");
    const uIdx = s.indexOf("#units\n");
    const fIdx = s.indexOf("\n#files\n");
    const unitsText = uIdx < 0 ? "" : (fIdx < 0 ? s.slice(uIdx + 7) : s.slice(uIdx + 7, fIdx));
    const filesText = fIdx < 0 ? "" : s.slice(fIdx + 8);
    const enabled = {};
    for (const line of filesText.split("\n")) {
        const f = line.trim().split(/\s+/);
        if (f.length >= 2 && UNIT_NAME.test(f[0]) && !isTemplateUnit(f[0])) enabled[f[0]] = f[1];
    }
    const out = [];
    const seen = new Set();
    for (const line of unitsText.split("\n")) {
        const m = /^(\S+\.service)\s+(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/.exec(line.trim());
        if (!m || !UNIT_NAME.test(m[1]) || isTemplateUnit(m[1])) continue;
        seen.add(m[1]);
        out.push({
            unit: m[1],
            scope: sc,
            load: m[2],
            active: m[3],
            sub: m[4],
            desc: m[5] || "",
            fileState: enabled[m[1]] || ""
        });
    }
    for (const u of Object.keys(enabled)) {
        if (seen.has(u)) continue;
        out.push({ unit: u, scope: sc, load: "loaded", active: "inactive", sub: "dead", desc: "", fileState: enabled[u] });
    }
    return out.sort((a, b) => Number(b.active === "active") - Number(a.active === "active") || a.unit.localeCompare(b.unit));
}

function filterServices(list, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return Array.isArray(list) ? list.slice() : [];
    return (list || []).filter(s => s.unit.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q) || s.active.toLowerCase().includes(q));
}

function serviceActionArgv(unit, action, scope) {
    const u = String(unit || "");
    if (!UNIT_NAME.test(u) || isTemplateUnit(u) || !SVC_ACTIONS.has(action)) return null;
    if (scope === "user") return ["systemctl", "--user", action, u];
    return ["pkexec", "systemctl", action, u];
}

function serviceError(exitCode, stderrText) {
    const code = Number(exitCode) || 0;
    if (code === 0 || code === 126) return "";
    const text = String(stderrText || "").trim();
    if (/dismissed|cancelled|canceled/i.test(text)) return "";
    const first = text.split("\n").map(l => l.trim()).find(Boolean);
    return first || ("Exit " + code);
}

function procDetailArgv(pid) {
    const n = Number(pid);
    if (!Number.isInteger(n) || n <= 0) return null;
    const p = String(n);
    const script = [
        'printf "#cmd\\n"; tr "\\0" " " < /proc/' + p + '/cmdline 2>/dev/null',
        'printf "\\n#cwd\\n"; readlink /proc/' + p + '/cwd 2>/dev/null',
        'printf "\\n#threads\\n"; awk \'/^Threads:/{print $2}\' /proc/' + p + '/status 2>/dev/null',
        'printf "\\n#fds\\n"; ls -1 /proc/' + p + '/fd 2>/dev/null | wc -l'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseProcDetail(text) {
    const s = String(text || "");
    const get = (a, b) => {
        const i = s.indexOf(a + "\n");
        if (i < 0) return "";
        const from = i + a.length + 1;
        const j = b ? s.indexOf("\n" + b + "\n", from) : -1;
        return (j < 0 ? s.slice(from) : s.slice(from, j)).trim();
    };
    return {
        cmd: get("#cmd", "#cwd"),
        cwd: get("#cwd", "#threads"),
        threads: parseInt(get("#threads", "#fds"), 10) || 0,
        fds: parseInt(get("#fds", ""), 10) || 0
    };
}

function serviceDetailArgv(unit, scope) {
    const u = String(unit || "");
    if (!UNIT_NAME.test(u) || isTemplateUnit(u)) return null;
    const flag = scope === "user" ? "--user" : "--system";
    const jflag = scope === "user" ? "--user" : "";
    const script = 'printf "#props\\n"; systemctl ' + flag + ' show -p MainPID,MemoryCurrent,FragmentPath,ActiveEnterTimestamp -- "$1" 2>/dev/null; printf "\\n#logs\\n"; journalctl ' + jflag + ' -u "$1" -n 25 --no-pager -o short 2>/dev/null';
    return ["sh", "-c", script, "sh", u];
}

function parseServiceDetail(text) {
    const s = String(text || "");
    const pIdx = s.indexOf("#props\n");
    const lIdx = s.indexOf("\n#logs\n");
    const pText = pIdx < 0 ? "" : (lIdx < 0 ? s.slice(pIdx + 7) : s.slice(pIdx + 7, lIdx));
    const logs = lIdx < 0 ? "" : s.slice(lIdx + 7).trim();
    const kv = {};
    for (const line of pText.split("\n")) {
        const eq = line.indexOf("=");
        if (eq > 0) kv[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    return {
        mainPid: kv.MainPID && kv.MainPID !== "0" ? kv.MainPID : "",
        memory: kv.MemoryCurrent && /^\d+$/.test(kv.MemoryCurrent) ? Number(kv.MemoryCurrent) : null,
        fragmentPath: kv.FragmentPath || "",
        since: kv.ActiveEnterTimestamp || "",
        logs
    };
}

function formatRate(bps) {
    if (bps === null || bps === undefined) return "—";
    const n = Number(bps);
    if (!Number.isFinite(n)) return "—";
    if (n <= 0) return "0 B/s";
    const u = ["B/s", "KiB/s", "MiB/s", "GiB/s"];
    let v = n;
    let i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i === 0 ? Math.round(v) : v.toFixed(1)) + " " + u[i];
}

if (typeof module !== "undefined") {
    module.exports = {
        PROC_EXTRA_SH,
        parseCores,
        coreUsages,
        parseDiskStats,
        diskRates,
        parseProcIo,
        procIoRates,
        parseSsNet,
        procNetRates,
        parseCpuInfo,
        parseMemExtra,
        parseUptime,
        parseGpuExtra,
        parseNetInfo,
        hwSnapshotArgv,
        parseHwSnapshot,
        servicesArgv,
        isTemplateUnit,
        parseServices,
        filterServices,
        serviceActionArgv,
        serviceError,
        procDetailArgv,
        parseProcDetail,
        serviceDetailArgv,
        parseServiceDetail,
        formatRate
    };
}
