const LIMIT = 1200;

function _middle(a, b) {
    const n = a.length, m = b.length, max = Math.min(n + m, LIMIT), zero = max + 1;
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    for (let d = 0; d <= max; d++) {
        trace.push(v.slice(zero - d - 1, zero + d + 2));
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || k !== d && v[zero + k - 1] < v[zero + k + 1] ? v[zero + k + 1] : v[zero + k - 1] + 1;
            while (x < n && x - k < m && x - k >= 0 && a[x] === b[x - k]) x++;
            v[zero + k] = x;
            if (x >= n && x - k >= m) return _back(trace, n, m);
        }
    }
    return null;
}
function _back(trace, n, m) {
    const same = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
        const v = trace[d], k = x - y, at = i => v[i + d + 1];
        const fromK = k === -d || k !== d && at(k - 1) < at(k + 1) ? k + 1 : k - 1;
        const fromX = d === 0 ? 0 : at(fromK), fromY = d === 0 ? 0 : fromX - fromK;
        while (x > fromX && y > fromY) { x--; y--; same.push([x, y]); }
        x = fromX;
        y = fromY;
    }
    return same.reverse();
}
function hunks(a, b) {
    let p = 0, q = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const x = a.slice(p, a.length - q), y = b.slice(p, b.length - q);
    if (!x.length && !y.length) return [];
    const same = !x.length || !y.length ? [] : _middle(x, y) || [];
    const out = [];
    let i = 0, j = 0;
    for (const [s, t] of same.concat([[x.length, y.length]])) {
        if (s > i || t > j) out.push({ a: p + i, an: s - i, b: p + j, bn: t - j });
        i = s + 1;
        j = t + 1;
    }
    return out;
}
function kindAt(list, side, l) {
    for (const h of list) {
        const at = h[side], n = h[side + "n"];
        if (l < at) return "";
        if (l < at + n) return h.an && h.bn ? "changed" : "only";
    }
    return "";
}
function twin(list, side, l) {
    let shift = 0;
    const other = side === "a" ? "b" : "a";
    for (const h of list) {
        if (l < h[side]) break;
        if (l < h[side] + h[side + "n"]) return h[other] + Math.min(l - h[side], Math.max(0, h[other + "n"] - 1));
        shift = h[other] + h[other + "n"] - h[side] - h[side + "n"];
    }
    return Math.max(0, l + shift);
}
function near(list, side, l, delta) {
    if (!list.length) return null;
    return (delta > 0 ? list.find(h => h[side] > l) : list.slice().reverse().find(h => h[side] < l)) || (delta > 0 ? list[0] : list[list.length - 1]);
}

if (typeof module !== "undefined") module.exports = { hunks, kindAt, twin, near };
