// Geometry of the orbit panels (network, Bluetooth, sound, weather): a round core with round
// "planets" travelling on circular rings around it.

// The largest circular ring that fits a w×h area with a planet of `planet` px on it and `margin`
// px left for its label. Circles, not ellipses: the ring follows the shorter side.
function ringRadius(w, h, planet, margin) {
    return Math.max(0, Math.min(w, h) / 2 - planet / 2 - margin);
}

// Satellite i of n on a ring of radius r around (cx, cy), the ring turned by `angle`.
// depth ∈ [0,1]: 1 at the front (bottom of the ring), 0 at the back.
function place(cx, cy, r, angle, i, n) {
    const a = angle + i * (Math.PI * 2 / Math.max(1, n));
    return { a: n > 0 ? a : angle, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, depth: (Math.sin(a) + 1) / 2 };
}

// A wavy closed edge: r(θ) = R + amp·sin(waves·θ + phase), as n+1 points (first = last).
function wavePoints(cx, cy, R, amp, waves, phase, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n * Math.PI * 2;
        const r = R + amp * Math.sin(waves * t + phase);
        out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
    return out;
}

// n satellites over two rings: the inner one gets the first half (rounded up)
function rings(n) { const inner = Math.ceil(Math.max(0, n) / 2); return { inner, outer: Math.max(0, n) - inner }; }
// where satellite i of n goes: { ring: 0 inner | 1 outer, index on that ring, count on it }
function ringSlot(i, n) {
    const r = rings(n);
    return i < r.inner ? { ring: 0, index: i, count: r.inner } : { ring: 1, index: i - r.inner, count: r.outer };
}

// A wavy line from the edge of circle A (centre ax,ay radius ar) to the edge of circle B: `amp` px
// sideways, `waves` crests, shifted by `phase`; `n`+1 points. [] when the circles touch.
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

// [[radius, planets on it], …] → the radii worth drawing (an empty ring is not drawn).
function usedRings(rs) {
    return (rs || []).filter(r => r[1] > 0).map(r => r[0]);
}

if (typeof module !== "undefined") module.exports = { usedRings, ringRadius, place, wavePoints, rings, ringSlot, linkPoints };
