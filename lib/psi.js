// 6.41: memory pressure (PSI, /proc/pressure/memory). services/MemPressure.qml reads the file every
// 10 seconds (no process): "some" = the share of time at least one task waited for memory, "full" = all
// non-idle tasks did (thrashing). some avg10 past memPressure.warn (20 %) → a warning; full avg10 past
// memPressure.crit (10 %) → critical. One notice per episode (a worse level tells once more); the next
// one only after the pressure eased below half the warn threshold and 10 minutes passed. The notice
// names the biggest processes (one ps, only then).

function _line(text, kind) {
    const m = new RegExp("^" + kind + " avg10=([0-9.]+) avg60=([0-9.]+) avg300=([0-9.]+)", "m").exec(String(text || ""));
    return m ? { avg10: Number(m[1]), avg60: Number(m[2]), avg300: Number(m[3]) } : null;
}

function parse(text) {
    const some = _line(text, "some"), full = _line(text, "full");
    return some && full ? { some, full } : null;
}

function thresholds(warn, crit) {
    const c = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && v !== "" && v !== null ? Math.min(hi, Math.max(lo, n)) : d; };
    return { warn: c(warn, 5, 100, 20), crit: c(crit, 1, 100, 10) };
}

function level(p, warn, crit) {
    if (!p) return "";
    if (p.full.avg10 >= crit) return "crit";
    if (p.some.avg10 >= warn) return "warn";
    return "";
}

const COOLDOWN = 600000;
const RANK = { "": 0, warn: 1, crit: 2 };

function initial() { return { told: "", eased: true, lastAt: -Infinity }; }

// state, the level now, some avg10, now (ms), the warn threshold (default 20) → { state, notice }
function step(s, lvl, some, now, warn) {   // (warn: half of it ends an episode)
    const w = warn > 0 ? warn : 20;
    const st = Object.assign({}, s);
    let notice = "";
    if (st.told && some < w / 2) { st.eased = true; st.told = ""; }
    if (lvl) {
        if (!st.told) {
            if (st.eased && now - st.lastAt >= COOLDOWN) { notice = lvl; st.told = lvl; st.eased = false; st.lastAt = now; }
            else if (!st.eased) st.told = lvl;       // the same episode, already told
        } else if (RANK[lvl] > RANK[st.told]) { notice = lvl; st.told = lvl; st.lastAt = now; }
    }
    return { state: st, notice };
}

// `ps -eo rss=,comm= --sort=-rss` → the first n as { name, mb }
function top(text, n) {
    const out = [];
    for (const l of String(text || "").split("\n")) {
        const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(l);
        if (!m) continue;
        out.push({ name: m[2], mb: Math.round(Number(m[1]) / 1024) });
        if (out.length >= (n || 3)) break;
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { parse, thresholds, level, initial, step, top, COOLDOWN };
