function periodMs(value, unitMs, def, lo, hi) {
    const v = typeof value === "number" && isFinite(value) ? value : def;
    return Math.min(hi, Math.max(lo, v)) * unitMs;
}

if (typeof module !== "undefined") module.exports = { periodMs };
