function ringRadius(w, h, planet, margin) {
    return Math.max(0, Math.min(w, h) / 2 - planet / 2 - margin);
}

function place(cx, cy, r, angle, i, n) {
    const a = angle + i * (Math.PI * 2 / Math.max(1, n));
    return { a: n > 0 ? a : angle, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, depth: (Math.sin(a) + 1) / 2 };
}

function wavePoints(cx, cy, R, amp, waves, phase, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n * Math.PI * 2;
        const r = R + amp * Math.sin(waves * t + phase);
        out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
    return out;
}

function rings(n) { const inner = Math.ceil(Math.max(0, n) / 2); return { inner, outer: Math.max(0, n) - inner }; }
function ringSlot(i, n) {
    const r = rings(n);
    return i < r.inner ? { ring: 0, index: i, count: r.inner } : { ring: 1, index: i - r.inner, count: r.outer };
}

function linkPoints(ax, ay, ar, bx, by, br, amp, waves, phase, n) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len <= ar + br) return [];
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const sx = ax + ux * ar, sy = ay + uy * ar, span = len - ar - br, out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n, w = amp * Math.sin(Math.PI * t) * Math.sin(waves * Math.PI * 2 * t + phase);
        out.push([sx + ux * span * t + nx * w, sy + uy * span * t + ny * w]);
    }
    return out;
}

function usedRings(rs) {
    return (rs || []).filter(r => r[1] > 0).map(r => r[0]);
}

if (typeof module !== "undefined") module.exports = { usedRings, ringRadius, place, wavePoints, rings, ringSlot, linkPoints };
