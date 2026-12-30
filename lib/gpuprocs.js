const PMON = ["nvidia-smi", "pmon", "-s", "um", "-d", "3"];

function pmonHeader(line) {
    const f = String(line).replace(/^#/, "").trim().split(/\s+/);
    return /^#/.test(String(line)) && f.includes("pid") && f.includes("sm") ? f : null;
}
function pmon(header, lines) {
    const at = k => header ? header.indexOf(k) : -1;
    const pid = at("pid"), sm = at("sm"), fb = at("fb"), out = {};
    if (pid < 0) return out;
    for (const line of lines || []) {
        const f = String(line).trim().split(/\s+/);
        if (!/^\d+$/.test(f[pid] || "")) continue;
        const num = i => i >= 0 && /^\d+$/.test(f[i] || "") ? Number(f[i]) : null;
        const mem = num(fb);
        merge(out, f[pid], { gpu: num(sm), vram: mem === null ? null : mem * 1048576 });
    }
    return out;
}

function most(a, b) { return a === null ? b : b === null ? a : Math.max(a, b); }
function plus(a, b) { return a === null ? b : b === null ? a : a + b; }
function merge(out, pid, v) {
    const o = out[pid];
    out[pid] = o ? { gpu: most(o.gpu, v.gpu), vram: plus(o.vram, v.vram) } : { gpu: v.gpu, vram: v.vram };
}
function together(a, b) {
    const out = {};
    for (const src of [a, b]) for (const pid in src || {}) merge(out, pid, src[pid]);
    return out;
}

const SIZES = { "": 1, KiB: 1024, MiB: 1048576, GiB: 1073741824 };
const FD_SH = 'echo "#gpu $(cut -d" " -f1 /proc/uptime)"; find /proc/[0-9]*/fd -maxdepth 1 -lname "/dev/dri/*" -printf "%hinfo/%f\\n" 2>/dev/null | xargs -r grep -sH "^drm-"; :';

function fdinfo(text, skipNvidia) {
    const files = {};
    let at = null;
    for (const line of String(text || "").split("\n")) {
        const head = /^#gpu (\d+(?:\.\d+)?)$/.exec(line);
        if (head) { at = Number(head[1]); continue; }
        const m = /^\/proc\/(\d+)\/fdinfo\/(\d+):drm-([a-z0-9-]+):\s*(.*?)\s*$/.exec(line);
        if (!m) continue;
        const name = m[1] + "/" + m[2], f = files[name] || (files[name] = { pid: Number(m[1]), fd: Number(m[2]), key: {} });
        f.key[m[3]] = m[4];
    }
    const clients = {};
    for (const f of Object.values(files).sort((a, b) => a.pid - b.pid || a.fd - b.fd)) {
        if (f.key["client-id"] === undefined || skipNvidia && /^nvidia/.test(f.key.driver || "")) continue;
        const id = (f.key.pdev || f.key.driver || "") + "#" + f.key["client-id"];
        if (!clients[id]) clients[id] = { pid: f.pid, engines: engines(f.key), vram: vram(f.key) };
    }
    return { at, clients };
}
function engines(key) {
    const out = {};
    for (const k in key) {
        let m = /^engine-(?!capacity-)(.+)$/.exec(k);
        if (m) out[m[1]] = { ns: parseFloat(key[k]) || 0, room: parseInt(key["engine-capacity-" + m[1]], 10) || 1 };
        m = /^cycles-(.+)$/.exec(k);
        if (m && key["total-cycles-" + m[1]] !== undefined)
            out[m[1]] = { cycles: parseFloat(key[k]) || 0, total: parseFloat(key["total-cycles-" + m[1]]) || 0, room: parseInt(key["engine-capacity-" + m[1]], 10) || 1 };
    }
    return out;
}
function vram(key) {
    for (const kind of ["resident-", "memory-", "total-"]) {
        const names = Object.keys(key).filter(k => k.startsWith(kind) && /^vram/.test(k.slice(kind.length)));
        if (names.length) return names.reduce((sum, k) => {
            const m = /^(\d+)\s*(KiB|MiB|GiB|)$/.exec(key[k]);
            return sum + (m ? Number(m[1]) * SIZES[m[2]] : 0);
        }, 0);
    }
    return null;
}
function share(prev, cur, seconds) {
    if (!prev) return null;
    const part = cur.total !== undefined ? (cur.total > prev.total ? (cur.cycles - prev.cycles) / (cur.total - prev.total) : 0)
                                         : seconds > 0 ? (cur.ns - prev.ns) / 1e9 / seconds : 0;
    return Math.max(0, part / cur.room);
}
function fromFdinfo(prev, cur) {
    const byPid = {}, out = {};
    const seconds = prev && prev.at !== null && cur.at !== null ? cur.at - prev.at : 0;
    for (const id in cur.clients) {
        const c = cur.clients[id], old = prev && prev.clients[id];
        const p = byPid[c.pid] || (byPid[c.pid] = { load: {}, vram: null });
        p.vram = plus(p.vram, c.vram);
        for (const e in c.engines) {
            const s = seconds > 0 ? share(old && old.engines[e], c.engines[e], seconds) : null;
            if (s !== null) p.load[e] = (p.load[e] || 0) + s;
        }
    }
    for (const pid in byPid) {
        const loads = Object.values(byPid[pid].load);
        out[pid] = { gpu: loads.length ? Math.min(100, Math.round(Math.max.apply(null, loads) * 1000) / 10) : null, vram: byPid[pid].vram };
    }
    return out;
}

function sources(probe) {
    if (!probe) return { pmon: false, fdinfo: false };
    const nvidia = !!probe.nvidia && probe.smi === true;
    return { pmon: nvidia, fdinfo: !(nvidia && probe.cards <= 1) };
}
function has(table, kind) { return Object.values(table || {}).some(v => v[kind] !== null); }
function seen(before, table) { return { gpu: before.gpu || has(table, "gpu"), vram: before.vram || has(table, "vram") }; }
function missing(known, samples) { return samples < 10 || known.gpu ? "" : known.vram ? "percent" : "all"; }

if (typeof module !== "undefined") module.exports = { PMON, FD_SH, pmonHeader, pmon, fdinfo, fromFdinfo, together, sources, has, seen, missing };
