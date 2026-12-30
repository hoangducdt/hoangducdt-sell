const PHYS_DISK = /^(nvme\d+n\d+|sd[a-z]+|vd[a-z]+|mmcblk\d+|xvd[a-z]+)$/;
const UNIT_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9@._:-]|\\x[0-9a-fA-F]{2})*\.service$/;
const SVC_ACTIONS = new Set(["start", "stop", "restart", "enable", "disable"]);

function isTemplateUnit(unit) { return /@\.service$/.test(String(unit || "")); }

const REFRESH_RATES = [1000, 2000, 5000, 0];

function clampRefreshMs(ms) {
    const n = Number(ms);
    return REFRESH_RATES.includes(n) ? n : 2000;
}

function parseCores(statText) {
    const out = {};
    for (const line of String(statText || "").split("\n")) {
        const m = /^cpu(\d+)\s+(.+)$/.exec(line.trim());
        if (!m) continue;
        const f = m[2].trim().split(/\s+/).map(Number);
        if (f.length < 4 || f.some(isNaN)) continue;
        const idle = f[3] + (f[4] || 0);
        const sys = (f[2] || 0) + (f[5] || 0) + (f[6] || 0);
        const total = f.reduce((a, b) => a + b, 0);
        out[Number(m[1])] = { idle, sys, total };
    }
    return out;
}

function coreUsages(prev, cur) {
    const ids = Object.keys(cur || {}).map(Number).sort((a, b) => a - b);
    return ids.map(id => {
        const a = prev && prev[id];
        const b = cur[id];
        if (!a || !b) return { id, pct: 0, kernelPct: 0 };
        const dt = b.total - a.total;
        const pct = dt > 0 ? Math.max(0, Math.min(100, (1 - (b.idle - a.idle) / dt) * 100)) : 0;
        const kPct = dt > 0 ? Math.max(0, Math.min(100, (b.sys - a.sys) / dt * 100)) : 0;
        return { id, pct: Math.round(pct * 10) / 10, kernelPct: Math.round(kPct * 10) / 10 };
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

function pushHist(map, key, val, maxLen) {
    const limit = maxLen || 30;
    const prev = (map && Array.isArray(map[key])) ? map[key] : [];
    const next = prev.length >= limit ? prev.slice(prev.length - limit + 1) : prev.slice();
    next.push(Number(val) || 0);
    return next;
}

function parseCpuLive(freqText, procCountText, loadText, fileNrText) {
    const freqs = [];
    for (const line of String(freqText || "").split("\n")) {
        const v = parseInt(line.trim(), 10);
        if (v > 0) freqs.push(v / 1000);
    }
    const curMhz = freqs.length ? Math.round(freqs.reduce((a, b) => a + b, 0) / freqs.length) : 0;
    const processes = parseInt(String(procCountText || "").trim(), 10) || 0;
    const lf = String(loadText || "").trim().split(/\s+/);
    let threads = 0;
    if (lf.length >= 4 && lf[3].indexOf("/") >= 0) {
        threads = parseInt(lf[3].split("/")[1], 10) || 0;
    }
    const fn = String(fileNrText || "").trim().split(/\s+/);
    const handles = fn.length >= 1 ? (parseInt(fn[0], 10) || 0) : 0;
    return { curMhz, processes, threads, handles };
}

function parseMemBreakdown(meminfoText, zramText) {
    const get = k => {
        const m = String(meminfoText || "").match(new RegExp("^" + k + ":\\s+(\\d+)", "m"));
        return m ? parseInt(m[1], 10) * 1024 : 0;
    };
    const total = get("MemTotal");
    const free = get("MemFree");
    const buffers = get("Buffers");
    const cached = get("Cached");
    const reclaim = get("SReclaimable");
    const available = get("MemAvailable");
    const swapTotal = get("SwapTotal");
    const swapFree = get("SwapFree");
    let zramOrig = 0, zramCompr = 0;
    for (const line of String(zramText || "").split("\n")) {
        const f = line.trim().split(/\s+/);
        if (f.length >= 2) {
            const o = parseInt(f[0], 10) || 0;
            const c = parseInt(f[1], 10) || 0;
            zramOrig += o;
            zramCompr += c;
        }
    }
    const cache = buffers + cached + reclaim;
    const used = Math.max(0, total - free - cache - zramCompr);
    const denom = total > 0 ? total : 1;
    return {
        total,
        used,
        cache,
        zram: zramCompr,
        zramOrig,
        free,
        cached,
        buffers,
        available,
        swapTotal,
        swapFree,
        usedPct: Math.min(1, used / denom),
        cachePct: Math.min(1, cache / denom),
        zramPct: Math.min(1, zramCompr / denom),
        freePct: Math.min(1, free / denom)
    };
}

function parseRamModules(udevText) {
    const props = {};
    for (const line of String(udevText || "").split("\n")) {
        const at = line.indexOf("=");
        if (at > 0) props[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    const ids = [];
    for (const k of Object.keys(props)) {
        const m = /^MEMORY_DEVICE_(\d+)_/.exec(k);
        if (m && ids.indexOf(m[1]) < 0) ids.push(m[1]);
    }
    const filled = ids.filter(i => props["MEMORY_DEVICE_" + i + "_PRESENT"] !== "0" && Number(props["MEMORY_DEVICE_" + i + "_SIZE"]) > 0);
    if (!filled.length) return null;
    const first = k => filled.map(i => props["MEMORY_DEVICE_" + i + "_" + k]).find(v => v && !/^(unknown|other|0)$/i.test(v)) || "";
    const mts = first("CONFIGURED_SPEED_MTS") || first("SPEED_MTS");
    return {
        slots: Math.max(Number(props.MEMORY_ARRAY_NUM_DEVICES) || 0, ids.length),
        usedSlots: filled.length,
        type: first("TYPE"),
        speed: mts ? mts + " MT/s" : ""
    };
}

function _diskType(dev) {
    const name = String(dev.name || "");
    const tran = String(dev.tran || "").toLowerCase();
    if (name.indexOf("nvme") === 0 || tran === "nvme") return "NVMe";
    if (tran === "usb") return "USB";
    if (dev.rota === true || dev.rota === 1 || dev.rota === "1") return "HDD";
    return "SSD";
}

function _walkDiskTree(node, acc) {
    if (!node) return;
    const mps = Array.isArray(node.mountpoints) ? node.mountpoints : (node.mountpoint ? [node.mountpoint] : []);
    for (const mp of mps) {
        if (mp === "/" || mp === "/boot" || mp === "/boot/efi") acc.isSystem = true;
    }
    const fsz = Number(node.fssize) || 0;
    if (fsz > 0) acc.formatted += fsz;
    if (Array.isArray(node.children)) {
        for (const ch of node.children) _walkDiskTree(ch, acc);
    }
}

function parseSmartMap(managedJson) {
    let objects;
    try { objects = JSON.parse(managedJson || "").data[0]; } catch (e) { return {}; }
    const U = "org.freedesktop.UDisks2.";
    const val = (face, key) => face && face[key] ? face[key].data : undefined;
    const out = {};
    for (const path of Object.keys(objects || {})) {
        const at = path.indexOf("/block_devices/");
        const drive = at >= 0 && objects[val(objects[path][U + "Block"], "Drive")];
        if (!drive) continue;
        const ata = drive[U + "Drive.Ata"], nvme = drive[U + "NVMe.Controller"];
        const name = path.slice(at + 15);
        if (val(ata, "SmartEnabled") && val(ata, "SmartUpdated") > 0) out[name] = val(ata, "SmartFailing") ? "warn" : "ok";
        else if (val(nvme, "SmartUpdated") > 0) out[name] = (val(nvme, "SmartCriticalWarning") || []).length ? "warn" : "ok";
    }
    return out;
}

function parseDiskMeta(lsblkJson, smartText) {
    let data;
    try { data = JSON.parse(lsblkJson || ""); } catch (e) { return {}; }
    const devs = data && Array.isArray(data.blockdevices) ? data.blockdevices : [];
    const smart = parseSmartMap(smartText);
    const out = {};
    for (const d of devs) {
        if (!d || !d.name || !PHYS_DISK.test(d.name)) continue;
        const acc = { isSystem: false, formatted: 0 };
        _walkDiskTree(d, acc);
        const size = Number(d.size) || 0;
        const tran = String(d.tran || "").toLowerCase();
        const removable = d.rm === true || d.rm === 1 || d.rm === "1" || tran === "usb";
        out[d.name] = {
            name: d.name,
            model: String(d.model || "").trim(),
            kind: _diskType(d),
            size,
            formatted: acc.formatted,
            isSystem: acc.isSystem,
            removable: removable && !acc.isSystem,
            smart: smart[d.name] || ""
        };
    }
    return out;
}

function ejectDiskArgv(name) {
    const n = String(name || "");
    if (!PHYS_DISK.test(n)) return null;
    const dev = "/dev/" + n;
    const script = 'export LC_ALL=C; lsblk -nr -o PATH,FSTYPE,MOUNTPOINTS "$1" | tac | while read -r p t m; do '
        + 'if [ "$t" = crypto_LUKS ]; then udisksctl lock --no-user-interaction -b "$p" >/dev/null 2>&1 || true; '
        + 'elif [ -n "$m" ]; then udisksctl unmount --no-user-interaction -b "$p" >/dev/null || exit 1; fi; done || exit 1; '
        + 'udisksctl power-off --no-user-interaction -b "$1"';
    return ["sh", "-c", script, "sh", dev];
}

function parseNetDev(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const idx = line.indexOf(":");
        if (idx <= 0) continue;
        const name = line.slice(0, idx).trim();
        if (!name || name === "lo") continue;
        const f = line.slice(idx + 1).trim().split(/\s+/);
        if (f.length < 10) continue;
        out[name] = { rxBytes: Number(f[0]) || 0, txBytes: Number(f[8]) || 0 };
    }
    return out;
}

function netRates(prev, cur, dtSec) {
    const dt = Number(dtSec) || 0;
    const out = {};
    for (const name of Object.keys(cur || {})) {
        const b = cur[name];
        const a = prev && prev[name];
        const rxBps = (a && dt > 0) ? Math.round(Math.max(0, b.rxBytes - a.rxBytes) / dt) : 0;
        const txBps = (a && dt > 0) ? Math.round(Math.max(0, b.txBytes - a.txBytes) / dt) : 0;
        out[name] = { rxBps, txBps, rxTotal: b.rxBytes, txTotal: b.txBytes };
    }
    return out;
}

function parseWifiInfo(nmcliText, wirelessText) {
    const out = {};
    for (const line of String(nmcliText || "").split("\n")) {
        const s = line.trim();
        if (!s) continue;
        const parts = s.split(":");
        if (parts.length < 4 || parts[1] !== "yes") continue;
        const dev = parts[0];
        const signal = parseInt(parts[parts.length - 1], 10);
        const ssid = parts.slice(2, parts.length - 1).join(":").replace(/\\(.)/g, "$1");
        if (dev) out[dev] = { ssid, signal: Number.isFinite(signal) ? signal : null };
    }
    for (const line of String(wirelessText || "").split("\n")) {
        const idx = line.indexOf(":");
        if (idx <= 0) continue;
        const dev = line.slice(0, idx).trim();
        const f = line.slice(idx + 1).trim().split(/\s+/);
        if (f.length < 3 || !dev) continue;
        const qual = parseFloat(f[1]);
        const pct = Number.isFinite(qual) ? Math.max(0, Math.min(100, Math.round((qual / 70) * 100))) : null;
        if (!out[dev]) out[dev] = { ssid: "", signal: pct };
        else if (out[dev].signal === null) out[dev].signal = pct;
    }
    return out;
}

function parseFans(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const parts = line.trim().split("\t");
        if (parts.length < 2) continue;
        const rpm = parseInt(parts[1], 10);
        if (!Number.isFinite(rpm) || rpm < 0) continue;
        out.push({ label: parts[0], rpm });
    }
    return out;
}

function normPci(s) {
    const t = String(s || "").trim().toLowerCase();
    const m = /^0*([0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-9a-f])$/.exec(t);
    return m ? m[1] : t;
}

function pcieGenFromSpeed(speedText) {
    const v = parseFloat(String(speedText || ""));
    if (!Number.isFinite(v)) return "";
    if (v >= 60) return "6";
    if (v >= 30) return "5";
    if (v >= 15) return "4";
    if (v >= 7.5) return "3";
    if (v >= 4.5) return "2";
    if (v >= 2.0) return "1";
    return "";
}

function parseGpuExtra(nvLine) {
    const p = String(nvLine || "").trim().split(",").map(s => s.trim());
    if (p.length < 7 || !p[0]) return null;
    const num = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
    const pci = p.length > 11 ? normPci(p[11]) : "";
    return {
        id: pci || p[0],
        pci,
        name: p[0],
        driver: p[1] || "",
        pcie: p[2] && p[3] ? ("PCIe Gen" + p[2] + " x" + p[3]) : "",
        busyPct: null,
        vramUsed: null,
        vramTotal: null,
        fanPct: num(p[4]),
        fanRpm: null,
        tempC: null,
        encPct: num(p[5]),
        decPct: num(p[6]),
        gfxMhz: p.length > 7 ? num(p[7]) : null,
        memMhz: p.length > 8 ? num(p[8]) : null,
        powerW: p.length > 9 ? num(p[9]) : null,
        powerLimitW: p.length > 10 ? num(p[10]) : null
    };
}

function parseGpuList(nvText, drmText) {
    const out = [];
    const seenPci = new Set();
    for (const line of String(nvText || "").split("\n")) {
        const g = parseGpuExtra(line);
        if (!g) continue;
        if (g.pci) seenPci.add(g.pci);
        out.push(g);
    }
    const vendorName = { "0x1002": "AMD GPU", "0x8086": "Intel GPU", "0x10de": "NVIDIA GPU" };
    const num = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
    for (const line of String(drmText || "").split("\n")) {
        if (!line.trim()) continue;
        const f = line.split("\t");
        if (f.length < 4) continue;
        const card = f[0].trim();
        const vendor = f[1].trim().toLowerCase();
        const driver = f[2].trim();
        const pci = normPci(f[3]);
        if (pci && seenPci.has(pci)) continue;
        if (!card || (!vendor && !driver)) continue;
        const gen = pcieGenFromSpeed(f[4]);
        const width = parseInt(f[5], 10);
        const pcie = gen && width > 0 ? ("PCIe Gen" + gen + " x" + width) : "";
        const busyPct = num(f[6]);
        const vramUsed = num(f[7]);
        const vramTotal = num(f[8]);
        const gfxMhz = num(f[9]);
        const memMhz = num(f[10]);
        const pUw = num(f[11]);
        const pCapUw = num(f[12]);
        const fanRpm = num(f[13]);
        const tempMc = num(f[14]);
        const label = (f[15] || "").trim() || vendorName[vendor] || card;
        if (pci) seenPci.add(pci);
        out.push({
            id: pci || card,
            pci,
            name: label,
            driver,
            pcie,
            busyPct,
            vramUsed,
            vramTotal,
            fanPct: null,
            fanRpm: fanRpm !== null ? Math.round(fanRpm) : null,
            tempC: tempMc !== null ? Math.round(tempMc / 1000) : null,
            encPct: null,
            decPct: null,
            gfxMhz,
            memMhz,
            powerW: pUw !== null ? Math.round(pUw / 100000) / 10 : null,
            powerLimitW: pCapUw !== null ? Math.round(pCapUw / 100000) / 10 : null
        });
    }
    return out;
}

const SVC_ACTIVE = {
    active: "Đang chạy",
    inactive: "Không chạy",
    failed: "Lỗi",
    activating: "Đang khởi động",
    deactivating: "Đang dừng",
    reloading: "Đang nạp lại"
};
const SVC_SUB = {
    running: "hoạt động",
    exited: "đã chạy xong",
    dead: "đã tắt",
    waiting: "đang chờ",
    failed: "thất bại",
    start: "đang bật",
    stop: "đang tắt",
    "auto-restart": "tự khởi động lại"
};

function serviceStateKeys(active, sub) {
    return {
        activeKey: SVC_ACTIVE[active] || String(active || ""),
        subKey: SVC_SUB[sub] || String(sub || "")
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

const HW_STATIC_MARKS = ["#cpu", "#lsblk", "#smart", "#dmi"];

function hwStaticArgv() {
    const script = [
        'printf "#cpu\\n"; LC_ALL=C lscpu 2>/dev/null',
        'printf "\\n#lsblk\\n"; lsblk -J -b -o NAME,MODEL,TYPE,SIZE,ROTA,TRAN,RM,MOUNTPOINTS,FSSIZE 2>/dev/null || printf "{}"',
        'printf "\\n#smart\\n"; busctl --system -j call org.freedesktop.UDisks2 /org/freedesktop/UDisks2 org.freedesktop.DBus.ObjectManager GetManagedObjects 2>/dev/null',
        'printf "\\n#dmi\\n"; udevadm info -q property -p /sys/class/dmi/id 2>/dev/null || true'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseHwStatic(text) {
    const s = String(text || "");
    const out = {};
    const keys = ["cpu", "lsblk", "smart", "dmi"];
    for (let i = 0; i < HW_STATIC_MARKS.length; i++) {
        const mark = HW_STATIC_MARKS[i] + "\n";
        const start = s.indexOf(mark);
        if (start < 0) { out[keys[i]] = ""; continue; }
        const from = start + mark.length;
        const next = i + 1 < HW_STATIC_MARKS.length ? s.indexOf("\n" + HW_STATIC_MARKS[i + 1] + "\n", from) : -1;
        out[keys[i]] = (next < 0 ? s.slice(from) : s.slice(from, next)).trim();
    }
    return out;
}

const HW_MARKS = ["#stat", "#diskstats", "#meminfo", "#zram", "#uptime", "#loadavg", "#filenr", "#proccnt", "#cpufreq", "#gpu", "#gpudrm", "#net", "#netspeed", "#netdev", "#wifi", "#wireless", "#fans"];

function hwSnapshotArgv() {
    const drmSh = 'for d in /sys/class/drm/card[0-9]*; do case "${d##*/}" in *-*) continue;; esac; dev="$d/device"; [ -d "$dev" ] || continue; c=${d##*/}; v=$(cat "$dev/vendor" 2>/dev/null); drv=$(sed -n "s/^DRIVER=//p" "$dev/uevent" 2>/dev/null); pci=$(sed -n "s/^PCI_SLOT_NAME=//p" "$dev/uevent" 2>/dev/null); spd=$(cat "$dev/current_link_speed" 2>/dev/null); wid=$(cat "$dev/current_link_width" 2>/dev/null); busy=$(cat "$dev/gpu_busy_percent" 2>/dev/null); vu=$(cat "$dev/mem_info_vram_used" 2>/dev/null); vt=$(cat "$dev/mem_info_vram_total" 2>/dev/null); sc=$(awk "/\\*/{gsub(/[^0-9]/,\\\"\\\",\\$2);print \\$2;exit}" "$dev/pp_dpm_sclk" 2>/dev/null); [ -z "$sc" ] && sc=$(cat "$d/gt_cur_freq_mhz" 2>/dev/null); mc=$(awk "/\\*/{gsub(/[^0-9]/,\\\"\\\",\\$2);print \\$2;exit}" "$dev/pp_dpm_mclk" 2>/dev/null); hw=$(ls -d "$dev"/hwmon/hwmon* 2>/dev/null | head -n1); pw=""; pc=""; fr=""; tc=""; if [ -n "$hw" ]; then pw=$(cat "$hw/power1_average" 2>/dev/null || cat "$hw/power1_input" 2>/dev/null); pc=$(cat "$hw/power1_cap" 2>/dev/null); fr=$(cat "$hw/fan1_input" 2>/dev/null); tc=$(cat "$hw/temp1_input" 2>/dev/null); fi; lbl=""; [ -n "$pci" ] && lbl=$(lspci -s "$pci" -mm 2>/dev/null | awk -F\\\" "{print \\$6}"); printf "%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n" "$c" "$v" "$drv" "$pci" "$spd" "$wid" "$busy" "$vu" "$vt" "$sc" "$mc" "$pw" "$pc" "$fr" "$tc" "$lbl"; done';
    const script = [
        'printf "#stat\\n"; cat /proc/stat 2>/dev/null',
        'printf "\\n#diskstats\\n"; cat /proc/diskstats 2>/dev/null',
        'printf "\\n#meminfo\\n"; cat /proc/meminfo 2>/dev/null',
        'printf "\\n#zram\\n"; cat /sys/block/zram*/mm_stat 2>/dev/null || true',
        'printf "\\n#uptime\\n"; cat /proc/uptime 2>/dev/null',
        'printf "\\n#loadavg\\n"; cat /proc/loadavg 2>/dev/null',
        'printf "\\n#filenr\\n"; cat /proc/sys/fs/file-nr 2>/dev/null',
        'printf "\\n#proccnt\\n"; ls -1d /proc/[0-9]* 2>/dev/null | wc -l',
        'printf "\\n#cpufreq\\n"; cat /sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq 2>/dev/null || true',
        'printf "\\n#gpu\\n"; nvidia-smi --query-gpu=name,driver_version,pcie.link.gen.current,pcie.link.width.current,fan.speed,utilization.encoder,utilization.decoder,clocks.current.graphics,clocks.current.memory,power.draw,power.limit,pci.bus_id --format=csv,noheader,nounits 2>/dev/null || true',
        'printf "\\n#gpudrm\\n"; ' + drmSh,
        'printf "\\n#net\\n"; ip -j addr 2>/dev/null || printf "[]"',
        'printf "\\n#netspeed\\n"; for d in /sys/class/net/*; do n=${d##*/}; s=$(cat "$d/speed" 2>/dev/null); [ -n "$s" ] && printf "%s %s\\n" "$n" "$s"; done',
        'printf "\\n#netdev\\n"; cat /proc/net/dev 2>/dev/null',
        'printf "\\n#wifi\\n"; nmcli -t -f DEVICE,ACTIVE,SSID,SIGNAL dev wifi list --rescan no 2>/dev/null || true',
        'printf "\\n#wireless\\n"; cat /proc/net/wireless 2>/dev/null || true',
        'printf "\\n#fans\\n"; for f in /sys/class/hwmon/hwmon*/fan*_input; do [ -r "$f" ] || continue; dir=${f%/*}; base=${f%_input}; lbl=$(cat "${base}_label" 2>/dev/null || cat "$dir/name" 2>/dev/null || basename "$base"); rpm=$(cat "$f" 2>/dev/null); [ -n "$rpm" ] && printf "%s\\t%s\\n" "$lbl" "$rpm"; done'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseHwSnapshot(text) {
    const s = String(text || "");
    const out = {};
    const keys = ["stat", "diskstats", "meminfo", "zram", "uptime", "loadavg", "filenr", "proccnt", "cpufreq", "gpu", "gpudrm", "net", "netspeed", "netdev", "wifi", "wireless", "fans"];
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
    return first || "Không thực hiện được";
}

function procActionError(exitCode, stderrText) {
    const code = Number(exitCode) || 0;
    if (code === 0) return "";
    const text = String(stderrText || "").trim();
    if (/no such process/i.test(text)) return "";
    if (/not permitted|permission denied|eperm/i.test(text)) return "Không đủ quyền (tiến trình thuộc người dùng khác)";
    const first = text.split("\n").map(l => l.trim()).find(Boolean);
    return first || "Không thực hiện được";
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
    const logs = lIdx < 0 ? "" : s.slice(lIdx + 7).trim().replace(/^-- No entries --$/, "");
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
        pushHist,
        parseCores,
        coreUsages,
        parseDiskStats,
        diskRates,
        parseDiskMeta,
        parseSmartMap,
        ejectDiskArgv,
        parseProcIo,
        procIoRates,
        parseSsNet,
        procNetRates,
        parseCpuInfo,
        parseCpuLive,
        parseMemExtra,
        parseMemBreakdown,
        parseRamModules,
        parseUptime,
        parseGpuExtra,
        parseGpuList,
        REFRESH_RATES,
        clampRefreshMs,
        parseNetInfo,
        parseNetDev,
        netRates,
        parseWifiInfo,
        parseFans,
        hwStaticArgv,
        parseHwStatic,
        hwSnapshotArgv,
        parseHwSnapshot,
        servicesArgv,
        isTemplateUnit,
        parseServices,
        filterServices,
        serviceActionArgv,
        serviceError,
        procActionError,
        SVC_ACTIVE,
        SVC_SUB,
        serviceStateKeys,
        procDetailArgv,
        parseProcDetail,
        serviceDetailArgv,
        parseServiceDetail,
        formatRate
    };
}
