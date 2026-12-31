const MAX_TARGETS = 12;

function meterArgv(scriptPath, targets) {
    const clean = [];
    const seen = new Set();
    for (const t of (Array.isArray(targets) ? targets : [])) {
        const s = String(t || "").trim();
        if (!/^(s:|i:).+/.test(s) || seen.has(s)) continue;
        seen.add(s);
        clean.push(s);
        if (clean.length >= MAX_TARGETS) break;
    }
    if (!scriptPath || !clean.length) return [];
    return ["python3", "-I", String(scriptPath)].concat(clean);
}

function parseLine(line) {
    const s = String(line || "").trim();
    const sp = s.lastIndexOf(" ");
    if (sp <= 0) return null;
    const key = s.slice(0, sp).trim();
    const val = parseFloat(s.slice(sp + 1));
    if (!key || !Number.isFinite(val)) return null;
    return { key, level: Math.max(0, Math.min(1, val)) };
}

function targetsFor(tab, sinks, sources, streams, routes, recordings, showMonitors) {
    const out = [];
    const push = k => { if (k && out.indexOf(k) < 0 && out.length < MAX_TARGETS) out.push(k); };
    if (tab === 0) {
        for (const s of (sinks || [])) if (s && s.monitor) push("s:" + s.monitor);
    } else if (tab === 2) {
        for (const s of (sources || [])) {
            if (!s || !s.name) continue;
            if (!showMonitors && s.isMonitor) continue;
            push("s:" + s.name);
        }
    } else if (tab === 3) {
        const r = routes || {};
        for (const st of (streams || [])) {
            const info = st && r[String(st.id)];
            if (info && info.input !== undefined) push("i:" + info.input);
        }
    } else if (tab === 4) {
        for (const rec of (recordings || [])) if (rec && rec.source) push("s:" + rec.source);
    }
    return out;
}

const EMPTY = [0, 0, 0, 0, 0];
function loud(peak) { return peak > 0 ? Math.max(0, Math.min(1, 1 + 20 * Math.log10(peak) / 54)) : 0; }
function pushLevel(history, peak) {
    const next = history.slice(1).concat([Math.round(loud(peak) * 10) / 10]);
    return next.every((v, i) => v === history[i]) ? history : next;
}

if (typeof module !== "undefined") module.exports = { MAX_TARGETS, EMPTY, loud, pushLevel, meterArgv, parseLine, targetsFor };
