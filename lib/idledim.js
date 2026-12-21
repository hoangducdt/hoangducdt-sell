function dimAt(minutes, dimSeconds) {
    const m = Number(minutes) || 0, d = Number(dimSeconds) || 0;
    return m > 0 && d > 0 && m * 60 > d ? m * 60 - d : 0;
}

const TIMINGS = ["screenOffMinutes", "dimSeconds", "suspendMinutes", "lockMinutes"];
function effective(ac, battery, onBattery) {
    const out = {};
    const useBat = !!onBattery && !!battery && battery.enabled === true;
    for (const k of TIMINGS) {
        const a = Number(ac && ac[k]), b = Number(battery && battery[k]);
        const v = useBat && Number.isFinite(b) && b >= 0 ? b : a;
        out[k] = Number.isFinite(v) && v >= 0 ? v : 0;
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { dimAt, effective };
