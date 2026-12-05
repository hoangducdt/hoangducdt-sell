// A period from the config (hours, minutes…) → a Timer interval in ms that Qt accepts: kept within
// [lo, hi] units, a value that is not a number → the default. A Timer past 2^31 ms fires every
// millisecond (updates.intervalHours ≥ 597 did: 10 221 warnings a minute — audit 4 R1#M1).
//   periodMs(value, unitMs, def, lo, hi)
function periodMs(value, unitMs, def, lo, hi) {
    const v = typeof value === "number" && isFinite(value) ? value : def;
    return Math.min(hi, Math.max(lo, v)) * unitMs;
}

if (typeof module !== "undefined") module.exports = { periodMs };
