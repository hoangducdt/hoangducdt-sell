const MARGIN = 0.02;

function _limits(warnPct, critPct) {
    const w = Math.min(99, Math.max(50, Number(warnPct) || 90)) / 100;
    const c = Math.min(100, Math.max(w * 100, Number(critPct) || 97)) / 100;
    return { w, c };
}
function level(usage, warnPct, critPct) {
    const { w, c } = _limits(warnPct, critPct);
    if (!(usage >= 0)) return "ok";
    return usage >= c ? "crit" : usage >= w ? "warn" : "ok";
}

function parseDf(text) {
    const out = {}, seen = {};
    for (const line of String(text || "").split("\n").slice(1)) {
        const m = /^(.*\S)\s+(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line);
        if (!m) continue;
        const total = Number(m[2]), used = Number(m[3]), avail = Number(m[4]);
        const key = total + ":" + used;
        if (!(total > 0) || seen[key]) continue;
        seen[key] = true;
        out[m[1]] = { total, used, avail, usage: used / total };
    }
    return out;
}

function crossings(prev, disks, warnPct, critPct) {
    const { w, c } = _limits(warnPct, critPct);
    const levels = {}, notices = [];
    for (const [path, d] of Object.entries(disks || {})) {
        const was = (prev || {})[path] || "ok";
        let now = level(d.usage, warnPct, critPct);
        if (was === "crit" && now !== "crit" && d.usage >= c - MARGIN) now = "crit";
        if (was !== "ok" && now === "ok" && d.usage >= w - MARGIN) now = "warn";
        levels[path] = now;
        const rank = { ok: 0, warn: 1, crit: 2 };
        if (rank[now] > rank[was]) notices.push({ path, level: now, usage: d.usage, avail: d.avail });
    }
    return { levels, notices };
}

function paths(list) {
    const out = ["/"];
    for (const p of Array.isArray(list) ? list : [])
        if (typeof p === "string" && p.startsWith("/") && !/[\n\r]/.test(p) && out.indexOf(p) < 0) out.push(p);
    return out;
}

function gb(bytes) {
    const g = (Number(bytes) || 0) / 1e9;
    return (g >= 100 ? Math.round(g) : g.toFixed(1)) + " GB";
}

if (typeof module !== "undefined") module.exports = { level, parseDf, crossings, paths, gb };
