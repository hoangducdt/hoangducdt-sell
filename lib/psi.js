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

const LOW_BYTES = 2 * 1024 ** 3;
const LOW_SHARE = 0.15;

function shortOfRam(mem) {
    return !(mem.total > 0) || mem.total - mem.used < Math.min(LOW_BYTES, mem.total * LOW_SHARE);
}

function _lasting(kind, limit) { return Math.min(kind.avg10, kind.avg60) >= limit; }

function level(p, warn, crit, lowRam) {
    if (!p || !lowRam) return "";
    if (_lasting(p.full, crit)) return "crit";
    if (_lasting(p.some, warn)) return "warn";
    return "";
}

const COOLDOWN = 600000;
const RANK = { "": 0, warn: 1, crit: 2 };

function initial() { return { told: "", eased: true, lastAt: -Infinity }; }

function step(s, lvl, some, now, warn) {
    const w = warn > 0 ? warn : 20;
    const st = Object.assign({}, s);
    let notice = "";
    if (st.told && some < w / 2) { st.eased = true; st.told = ""; }
    if (lvl) {
        if (!st.told) {
            if (st.eased && now - st.lastAt >= COOLDOWN) { notice = lvl; st.told = lvl; st.eased = false; st.lastAt = now; }
            else if (!st.eased) st.told = lvl;
        } else if (RANK[lvl] > RANK[st.told]) { notice = lvl; st.told = lvl; st.lastAt = now; }
    }
    return { state: st, notice };
}

const SAME_MS = 3600000;
function again(last, name, lvl, now) {
    return !last || !name || last.name !== name || RANK[lvl] > RANK[last.lvl] || now - last.at >= SAME_MS;
}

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

if (typeof module !== "undefined") module.exports = { parse, thresholds, shortOfRam, level, initial, step, top, again, SAME_MS, COOLDOWN };
