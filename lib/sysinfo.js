function _cpuFields(line) {
    const f = String(line).trim().split(/\s+/).slice(1).map(Number);
    if (f.length < 4 || f.some(isNaN)) return null;
    const idle = f[3] + (f[4] || 0);
    const total = f.reduce((a, b) => a + b, 0);
    return { idle, total };
}

function cpuUsage(prev, cur) {
    const a = _cpuFields(prev), b = _cpuFields(cur);
    if (!a || !b) return 0;
    const dt = b.total - a.total;
    return dt > 0 ? Math.max(0, Math.min(1, 1 - (b.idle - a.idle) / dt)) : 0;
}

function memInfo(text) {
    const get = k => {
        const m = String(text).match(new RegExp("^" + k + ":\\s+(\\d+)", "m"));
        return m ? parseInt(m[1]) * 1024 : 0;
    };
    const total = get("MemTotal"), avail = get("MemAvailable");
    const used = Math.max(0, total - avail);
    const swapTotal = get("SwapTotal"), swapUsed = Math.max(0, swapTotal - get("SwapFree"));
    return { total, used, usage: total > 0 ? used / total : 0, swapTotal, swapUsed, swapUsage: swapTotal > 0 ? swapUsed / swapTotal : null };
}

function cpuTemp(sensors) {
    for (const chip in sensors) {
        if (!/^(k10temp|coretemp|zenpower)/.test(chip)) continue;
        const c = sensors[chip];
        for (const label of ["Tctl", "Tdie", "Package id 0"]) {
            const e = c[label];
            if (e) for (const k in e) if (/_input$/.test(k)) return e[k];
        }
    }
    return -1;
}

function cpuTempFile(lines) {
    const rows = String(lines || "").split("\n").map(l => l.split("\t")).filter(r => r.length === 3);
    for (const label of ["Tctl", "Tdie", "Package id 0"]) {
        const r = rows.find(x => /^(k10temp|coretemp|zenpower)/.test(x[0]) && x[1] === label);
        if (r) return r[2];
    }
    return "";
}
function milliC(text) {
    const v = parseInt(String(text || "").trim());
    return isNaN(v) ? -1 : v / 1000;
}

function smoothGpu(prev, cur) {
    if (!cur) return null;
    if (!prev) return cur;
    return Object.assign({}, cur, { usage: prev.usage + 0.35 * (cur.usage - prev.usage) });
}

const NV_QUERY = "--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,name";
function nvidia(line) {
    const p = String(line).split(",").map(s => s.trim());
    if (p.length < 5 || isNaN(parseFloat(p[0]))) return null;
    const withPower = p.length >= 6, w = withPower ? parseFloat(p[4]) : NaN;
    return { usage: parseFloat(p[0]) / 100, temp: parseFloat(p[1]), memUsed: parseFloat(p[2]), memTotal: parseFloat(p[3]),
             power: isNaN(w) ? -1 : w, name: p.slice(withPower ? 5 : 4).join(", ") };
}

function cava(line, max) {
    return String(line).split(";").filter(s => s !== "").map(v => Math.max(0, Math.min(1, parseInt(v) / max)));
}

function formatBytes(n) {
    const u = ["B", "KiB", "MiB", "GiB", "TiB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + " " + u[i];
}

function netDev(text) {
    const out = {};
    for (const line of String(text).split("\n")) {
        const m = line.match(/^\s*([^:\s]+):\s*(.*)$/);
        if (!m) continue;
        const f = m[2].trim().split(/\s+/).map(Number);
        if (f.length >= 9 && !isNaN(f[0]) && !isNaN(f[8])) out[m[1]] = { rx: f[0], tx: f[8] };
    }
    return out;
}

const VIRTUAL = /^(lo|docker|veth|br-|virbr|vnet|tap|podman|cni|flannel)/;
function netIfaces(dev) { return Object.keys(dev || {}).filter(k => !VIRTUAL.test(k)).sort(); }

function netRate(prev, cur, dt, iface) {
    if (!prev || !cur || !(dt > 0)) return { rx: 0, tx: 0 };
    const names = !iface || iface === "auto" ? netIfaces(cur) : [iface];
    let rx = 0, tx = 0;
    for (const n of names) {
        const a = prev[n], b = cur[n];
        if (!a || !b) continue;
        rx += Math.max(0, b.rx - a.rx);
        tx += Math.max(0, b.tx - a.tx);
    }
    return { rx: rx / dt, tx: tx / dt };
}

function dfFiles(text) {
    const out = {};
    for (const line of String(text).split("\n").slice(1)) {
        const m = /^(.*\S)\s+(\d+)\s+(\d+)\s*$/.exec(line);
        if (!m) continue;
        const total = Number(m[2]), used = Number(m[3]);
        if (total > 0) out[m[1]] = { total, used, usage: used / total };
    }
    return out;
}

function usageKeys(cells) {
    const k = [].concat(cells || []);
    return k.includes("cpu") && !k.includes("temp") ? k.concat("temp") : k;
}
function needsOf(keys, glance, ms) {
    const fast = !glance, own = ms > 0 ? { ms } : {};
    if (!keys) return Object.assign({ gpu: true, temp: true, disk: true, power: false, paths: ["/"], hw: [], fast }, own);
    const k = [].concat(keys).map(String);
    return Object.assign({ gpu: k.some(x => x === "gpu" || x === "vram" || x === "gputemp"), temp: k.includes("temp"), disk: k.some(x => x === "disk" || x.indexOf("disk:") === 0),
             power: k.includes("power"), paths: k.filter(x => x === "disk" || x.indexOf("disk:") === 0).map(x => x === "disk" ? "/" : x.slice(5)), hw: k.filter(isHw), fast }, own);
}
const FAST_MS = 2000, GLANCE_MS = 5000, MIN_MS = 250;
function period(holders) { return Object.values(holders || {}).some(n => n.fast) ? FAST_MS : GLANCE_MS; }
function fastPeriod(holders) {
    const own = Object.values(holders || {}).filter(n => n.ms > 0).map(n => Math.max(MIN_MS, n.ms));
    return own.length ? Math.min.apply(null, own) : 0;
}

function gpuProbe(text) {
    const out = { nvidia: "", nvidiaBoot: "", amd: "", amdTemp: "", amdPower: "", amdName: "", smi: false, cards: 0, intel: false };
    const amds = [], temps = [], powers = [], names = {};
    for (const l of String(text || "").split("\n")) {
        const i = l.indexOf(" "), k = i < 0 ? l.trim() : l.slice(0, i), v = i < 0 ? "" : l.slice(i + 1).trim();
        if (k === "smi") out.smi = true;
        else if (k === "card") out.cards++;
        else if (k === "nvidia" && !out.nvidia) { const m = /^(\S+)(?:\s+(\d))?$/.exec(v); out.nvidia = m ? m[1] : v; out.nvidiaBoot = m && m[2] || ""; }
        else if (k === "amd") { const m = /^(\S+)(?:\s+(\d))?$/.exec(v); if (m) amds.push({ dir: m[1], boot: m[2] || "" }); }
        else if (k === "amdtemp") temps.push(v);
        else if (k === "amdpower") powers.push(v);
        else if (k === "gpuname") { const j = v.indexOf(" "); if (j > 0) names[v.slice(0, j)] = lspciName(v.slice(j + 1)); }
        else if (k === "intel") out.intel = true;
    }
    const pick = amds.find(a => a.boot === "0") || amds[0];
    if (pick) {
        out.amd = pick.dir;
        out.amdTemp = temps.find(t => t.indexOf(pick.dir + "/") === 0) || "";
        out.amdPower = powers.find(t => t.indexOf(pick.dir + "/") === 0) || "";
        out.amdName = names[pick.dir] || "";
    }
    return out;
}

function gpuHint(probe) {
    if (!probe) return "none";
    if (probe.nvidia && !probe.smi) return "smi";
    if (probe.intel && !probe.nvidia && !probe.amd) return "intel";
    return probe.nvidia ? "smi" : "none";
}

function lspciName(line) {
    const q = String(line || "").match(/"([^"]*)"/g);
    if (!q || q.length < 3) return "";
    const dev = q[2].slice(1, -1), m = /\[([^\]]+)\]\s*$/.exec(dev);
    return (m ? m[1] : dev).trim();
}
function amdGpu(busy, used, total, tempMilli, powerMicro, name) {
    const b = parseFloat(busy);
    if (isNaN(b)) return null;
    const u = parseFloat(used), t = parseFloat(total), c = parseFloat(tempMilli), w = parseFloat(powerMicro);
    return { usage: b / 100, temp: isNaN(c) ? 0 : Math.round(c / 1000), memUsed: isNaN(u) ? 0 : Math.round(u / 1048576), memTotal: isNaN(t) ? 0 : Math.round(t / 1048576),
             power: isNaN(w) ? -1 : Math.round(w / 1e5) / 10, name: name || "" };
}

function raplWatts(prevUj, prevMs, curUj, curMs, maxUj) {
    if ([prevUj, prevMs, curUj, curMs, maxUj].some(v => typeof v !== "number" || isNaN(v)) || curMs <= prevMs) return null;
    const d = curUj >= prevUj ? curUj - prevUj : maxUj - prevUj + curUj;
    return d / 1000 / (curMs - prevMs);
}

function nvidiaStream(p) {
    return !!p && !!p.nvidia && p.smi === true && (p.cards === 1 || p.nvidiaBoot === "1");
}

function gpuAwake(status) { return String(status || "").trim() !== "suspended"; }

const RESOURCES = ["cpu", "temp", "gpu", "gputemp", "vram", "ram", "swap", "net"];
const ICONS = { cpu: "memory", temp: "device_thermostat", gpu: "videogame_asset", gputemp: "thermostat", vram: "developer_board", ram: "memory_alt", swap: "swap_horiz", net: "swap_vert" };
function normResource(k) { return k === "disk" ? "disk:/" : String(k); }
function isResource(k) { return RESOURCES.indexOf(k) >= 0 || /^disk:\//.test(k) || isHw(k); }

const HW_RE = /^hw:[^/@]+(@[^/]+)?\/(temp|fan|in)\d+$/;
function isHw(k) { return HW_RE.test(String(k)); }
function hwKind(k) { const m = /\/(temp|fan|in)\d+$/.exec(String(k)); return m ? m[1] : ""; }
const HW_ICONS = { temp: "thermometer", fan: "mode_fan", in: "bolt" };
function hwSensors(text) {
    const out = [], seen = {};
    for (const line of String(text || "").split("\n")) {
        const p = line.split("\t");
        if (p.length < 3 || !p[0]) continue;
        const m = /\/((temp|fan|in)\d+)_input$/.exec(p[2]);
        if (!m) continue;
        const id = "hw:" + p[0] + (p[1] ? "@" + p[1] : "") + "/" + m[1];
        if (seen[id] || !isHw(id)) continue;
        seen[id] = true;
        out.push({ id, chip: p[0], dev: p[1] || "", kind: m[2], file: m[1], label: (p[3] || "").trim() || m[1], path: p[2] });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}
function hwValue(kind, raw) {
    const n = parseFloat(String(raw || "").trim());
    if (!isFinite(n)) return null;
    return kind === "temp" || kind === "in" ? n / 1000 : n;
}
function hwTitle(list, id) {
    if (!isHw(id)) return "";
    const s = (list || []).find(x => x.id === id);
    if (!s) { const m = /^hw:([^/@]+)(?:@[^/]+)?\/(.+)$/.exec(id); return m[1] + " · " + m[2]; }
    const twin = list.some(x => x.chip === s.chip && x.dev !== s.dev);
    return s.chip + (twin && s.dev ? " (" + s.dev + ")" : "") + " · " + s.label;
}
function hwWanted(holders) {
    const out = [];
    for (const n of Object.values(holders || {})) for (const k of (n && n.hw) || []) if (out.indexOf(k) < 0) out.push(k);
    return out;
}
function resourceList(list, dflt) {
    if (!Array.isArray(list)) return (dflt || []).slice();
    const out = [];
    for (const x of list) { const k = normResource(x); if (isResource(k) && out.indexOf(k) < 0) out.push(k); }
    return out;
}
function perfOptions(p) {
    const o = p || {};
    const rows = Array.isArray(o.rows) && o.rows.length ? o.rows
        : [resourceList(o.sources, ["cpu", "gpu", "ram", "disk:/"])].filter(r => r.length);
    const layout = ["rings", "bars", "text"].indexOf(o.layout) >= 0 ? o.layout : ["rings", "bars", "text"].indexOf(o.style) >= 0 ? o.style : "rings";
    return { rows: rows.length ? rows : [["cpu"]], layout, looks: o.looks && typeof o.looks === "object" ? o.looks : {}, iface: o.iface || "auto" };
}

function resourceRead(k, s) {
    k = normResource(k);
    s = s || {};
    const g = s.gpu;
    const frac = v => typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
    const pct = v => v === null ? "—" : Math.round(v * 100) + "%";
    const deg = v => typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v) + "°" : "—";
    let value = null, text = "—";
    if (k === "cpu") { value = frac(s.cpu); text = pct(value); }
    else if (k === "temp") { const t = s.cpuTemp; value = t >= 0 ? frac(t / 100) : null; text = deg(t); }
    else if (k === "gpu") { value = g ? frac(g.usage) : null; text = pct(value); }
    else if (k === "gputemp") { const t = g ? g.temp : -1; value = t >= 0 ? frac(t / 100) : null; text = deg(t); }
    else if (k === "vram") { value = g && g.memTotal > 0 ? frac(g.memUsed / g.memTotal) : null; text = pct(value); }
    else if (k === "ram") { value = frac(s.mem && s.mem.usage); text = pct(value); }
    else if (k === "swap") { value = frac(s.mem ? s.mem.swapUsage : null); text = pct(value); }
    else if (k === "net") { const n = s.net; text = n ? "↓" + formatBytes(Math.round(n.rx || 0)) + "/s ↑" + formatBytes(Math.round(n.tx || 0)) + "/s" : "—"; }
    else if (k.indexOf("disk:") === 0) { const d = (s.disks || {})[k.slice(5)]; value = d ? frac(d.usage) : null; text = pct(value); }
    else if (isHw(k)) {
        const kind = hwKind(k), v = (s.hw || {})[k], ok = typeof v === "number" && isFinite(v);
        if (kind === "temp") { value = ok ? frac(v / 100) : null; text = ok ? deg(v) : "—"; }
        else text = !ok ? "—" : kind === "fan" ? Math.round(v) + "rpm" : v.toFixed(2) + "V";
        return { k, icon: HW_ICONS[kind], value, text };
    }
    return { k, icon: ICONS[k] ?? "hard_drive", value, text };
}
function resourcePaths(list) { return resourceList(list, []).filter(k => k.indexOf("disk:") === 0).map(k => k.slice(5)); }

function pushHistory(hist, sample, max) {
    const out = {};
    for (const k in hist || {}) out[k] = hist[k];
    for (const k in sample || {}) {
        const v = sample[k];
        if (v === null || v === undefined || isNaN(v)) continue;
        out[k] = (out[k] || []).concat([Math.max(0, Math.min(1, Number(v)))]).slice(-max);
    }
    return out;
}
const SPANS = [2, 15, 60], FINE_MS = 125000, BUCKET_MS = 10000, KEEP_MS = 3610000;
function perfView(p) {
    const o = p || {};
    return { group: o.group !== false, sort: ["cpu", "mem", "gpu", "vram"].includes(o.sort) ? o.sort : "cpu", span: SPANS.includes(o.span) ? o.span : 2, record: o.record === true };
}
function newTrail() { return { fine: [], coarse: [] }; }
function trailAdd(trail, t, sample) {
    const v = {};
    for (const k in sample || {}) if (typeof sample[k] === "number" && isFinite(sample[k])) v[k] = Math.max(0, Math.min(1, sample[k]));
    const last = trail.fine[trail.fine.length - 1];
    if (last && last.t > t) { trail.fine = []; trail.coarse = trail.coarse.filter(b => b.t <= t); }
    trail.fine.push({ t, v });
    while (trail.fine[0].t < t - FINE_MS) trail.fine.shift();
    const start = Math.floor(t / BUCKET_MS) * BUCKET_MS;
    let b = trail.coarse[trail.coarse.length - 1];
    if (!b || b.t !== start) { b = { t: start, n: {}, v: {} }; trail.coarse.push(b); }
    for (const k in v) {
        b.n[k] = (b.n[k] || 0) + 1;
        b.v[k] = (b.v[k] || 0) + (v[k] - (b.v[k] || 0)) / b.n[k];
    }
    while (trail.coarse[0].t < t - KEEP_MS) trail.coarse.shift();
    return trail;
}
function trailLines(trail, key, now, minutes) {
    const span = minutes * 60000, fine = span <= 120000, gap = fine ? 12000 : 25000, out = [];
    let line = null, before = null;
    for (const p of fine ? trail.fine : trail.coarse) {
        const y = p.v[key], x = 1 - (now - p.t) / span;
        if (y === undefined || x < 0 || x > 1) continue;
        if (!line || p.t - before > gap) { line = []; out.push(line); }
        line.push([x, y]);
        before = p.t;
    }
    return out;
}
function cpuShare(pct, cores) {
    return cores > 0 ? Math.round(pct / cores * 10) / 10 : pct;
}

if (typeof module !== "undefined") module.exports = { SPANS, perfView, newTrail, trailAdd, trailLines, hwTitle, isHw, hwKind, hwSensors, hwValue, hwWanted, fastPeriod, lspciName, NV_QUERY, raplWatts, RESOURCES, normResource, resourceList, perfOptions, resourceRead, resourcePaths, pushHistory, cpuShare, usageKeys, needsOf, period, FAST_MS, GLANCE_MS, gpuProbe, gpuHint, nvidiaStream, smoothGpu, cpuTempFile, milliC, amdGpu, gpuAwake, cpuUsage, memInfo, cpuTemp, nvidia, cava, formatBytes, netDev, netIfaces, netRate, dfFiles };
