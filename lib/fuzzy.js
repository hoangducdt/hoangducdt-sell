// Small fuzzy matcher for the launcher. Case- and diacritic-insensitive.

function fold(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

function _isBoundary(t, i) {
    if (i === 0) return true;
    const p = t[i - 1];
    return p === " " || p === "-" || p === "_" || p === "." || p === "/";
}

// 0 = no match. Subsequence match; bonuses for word starts, consecutive runs, prefix.
function score(query, text) {
    const q = fold(query).trim();
    const t = fold(text);
    if (!q) return 1;
    if (t.startsWith(q)) return 1000 + q.length * 10 - t.length * 0.01;
    let s = 0, ti = 0, prev = -2;
    for (let qi = 0; qi < q.length; qi++) {
        const c = q[qi];
        if (c === " ") continue;
        // Prefer the next occurrence at a word boundary, else the next occurrence.
        let found = -1;
        for (let j = ti; j < t.length; j++) {
            if (t[j] === c && _isBoundary(t, j)) { found = j; break; }
        }
        const plain = t.indexOf(c, ti);
        if (plain < 0) return 0;
        if (found < 0 || (plain === prev + 1)) found = plain;
        s += 1;
        if (_isBoundary(t, found)) s += qi === 0 ? 13 : 5;
        if (found === prev + 1) s += 3;
        prev = found;
        ti = found + 1;
    }
    const idx = t.indexOf(q);
    if (idx >= 0) s += _isBoundary(t, idx) ? 40 : 3;
    return s - t.length * 0.01;
}

// keys(item) -> [primary, ...secondary]; boost(item) -> number (e.g. launch count)
// keepOrder: lists already in a meaningful order (clipboard history, pins: newest first) — ties
// (and everything, with no query) stay in input order instead of falling back to the name; by index,
// since QML's JS engine sorts unstably
function rank(query, items, keys, boost, keepOrder) {
    const scored = [];
    const fq = fold(query).trim();
    for (const it of items) {
        const ks = keys(it);
        let best = 0;
        for (let i = 0; i < ks.length; i++) {
            if (!ks[i]) continue;
            // Secondary keys (generic name, id, keywords) only count on a real substring match.
            if (i > 0 && fq && fold(ks[i]).indexOf(fq) < 0) continue;
            const v = score(query, ks[i]) * (i === 0 ? 1 : 0.6);
            if (v > best) best = v;
        }
        if (best > 0) scored.push({ it, s: best, b: boost(it) || 0, n: fold(ks[0] || ""), i: scored.length });
    }
    const empty = !fq;
    // Integer score first (so near-ties fall through), then boost, then exact score, then name.
    scored.sort((a, b) => (empty ? 0 : Math.floor(b.s) - Math.floor(a.s)) || b.b - a.b || (empty ? 0 : b.s - a.s)
        || (keepOrder ? a.i - b.i : a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
    return scored.map(x => x.it);
}

if (typeof module !== "undefined") module.exports = { fold, score, rank };
