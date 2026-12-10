// A lightning bolt through a row of points (the equaliser's band knobs): straight segments
// between the nodes broken into `sub` jagged steps, each pushed sideways by up to `jitter` px.
// Seeded, so one bolt is drawn the same on every frame of its run.

function _rng(seed) {
    let s = (Math.floor(seed) >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function boltPath(nodes, seed, jitter, sub) {
    const n = nodes || [];
    if (n.length < 2) return n.map(p => [p[0], p[1]]);
    const rnd = _rng(seed), k = Math.max(1, Math.round(sub));
    const out = [[n[0][0], n[0][1]]];
    for (let i = 0; i < n.length - 1; i++) {
        const [ax, ay] = n[i], [bx, by] = n[i + 1];
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const nx = -(by - ay) / len, ny = (bx - ax) / len;          // unit normal
        for (let j = 1; j < k; j++) {
            const t = j / k, off = (rnd() * 2 - 1) * jitter;
            out.push([ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off]);
        }
        out.push([bx, by]);
    }
    return out;
}

// The part of polyline `path` drawn at progress t ∈ [0,1] (by length): the bolt's running front.
function partial(path, t) {
    const p = path || [];
    if (p.length < 2 || t >= 1) return p.slice();
    let total = 0;
    for (let i = 1; i < p.length; i++) total += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    let left = Math.max(0, t) * total;
    const out = [p[0]];
    for (let i = 1; i < p.length && left > 0; i++) {
        const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        if (d <= left) { out.push(p[i]); left -= d; continue; }
        const f = left / d;
        out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]);
        break;
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { boltPath, partial };
