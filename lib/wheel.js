function delta(pixel, angle) {
    const a = angle / 2;
    return pixel !== 0 && Math.abs(pixel) >= Math.abs(a) ? pixel : a;
}

function wants(pos, max, d) {
    if (!(max > 0) || d === 0) return false;
    return d > 0 ? pos > 0.5 : pos < max - 0.5;
}

function velocity(prev, dtMs, d, scale, maxV) {
    const v = prev * Math.exp(-Math.max(0, dtMs) / 90) + d * scale;
    return Math.max(-maxV, Math.min(maxV, v));
}

if (typeof module !== "undefined") module.exports = { delta, wants, velocity };
