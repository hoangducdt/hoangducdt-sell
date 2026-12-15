// 6.44: warning / critical thresholds for the bar's resource chips (bar.sysmon.thresholds): per item
// { warn, crit } in percent (temperatures in °C); 0 = off. Disks keep their own (disks.warnPct /
// critPct, 6.37); the network has none.

const DEFAULTS = {
    cpu: { warn: 80, crit: 95 }, gpu: { warn: 90, crit: 98 }, ram: { warn: 80, crit: 92 },
    vram: { warn: 85, crit: 95 }, swap: { warn: 50, crit: 80 },
    temp: { warn: 80, crit: 90 }, gputemp: { warn: 80, crit: 90 }
};
const KEYS = Object.keys(DEFAULTS);

function _pct(v, d) { const n = Number(v); return isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : d; }
function settings(c) {
    const o = c && typeof c === "object" ? c : {}, out = {};
    for (const k of KEYS) {
        const x = o[k] && typeof o[k] === "object" ? o[k] : {}, d = DEFAULTS[k];
        const warn = _pct(x.warn, d.warn), crit = _pct(x.crit, d.crit);
        out[k] = { warn, crit: crit > 0 && crit < warn ? warn : crit };
    }
    return out;
}
// value: the item's 0..1 (resourceRead: temperatures are °C / 100) → "ok" | "warn" | "crit"
function level(k, value, s) {
    const t = (s || {})[k];
    if (!t || value === null || value === undefined || !isFinite(value)) return "ok";
    const p = value * 100;
    if (t.crit > 0 && p >= t.crit) return "crit";
    if (t.warn > 0 && p >= t.warn) return "warn";
    return "ok";
}

if (typeof module !== "undefined") module.exports = { DEFAULTS, KEYS, settings, level };
