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
        if (plain < 0) return typo(q, t);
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

// 6.96: edit distance (optimal string alignment: insert, delete, replace, swap two neighbours = 1)
function edits(a, b) {
    const n = a.length, m = b.length;
    if (!n) return m;
    if (!m) return n;
    let pp = null, p = [], c = [];
    for (let j = 0; j <= m; j++) p[j] = j;
    for (let i = 1; i <= n; i++) {
        c = [i];
        for (let j = 1; j <= m; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + cost);
            if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
            c[j] = v;
        }
        pp = p; p = c;
    }
    return p[m];
}

// A query with a typo (4+ letters; 1 edit, 2 from 8 letters) against a word of the text — whole or
// its start ("thnder" → Thunderbird). Below 1, so it ranks after every real match (rank floors).
const TYPO_MAX_TEXT = 80;
function typo(q, t) {
    const qq = q.replace(/ /g, "");
    if (qq.length < 4 || t.length > TYPO_MAX_TEXT) return 0;
    const budget = qq.length >= 8 ? 2 : 1;
    let best = budget + 1;
    for (const w of t.split(/[ \-_./]+/)) {
        if (!w || Math.abs(w.length - qq.length) > budget && w.length < qq.length) continue;
        best = Math.min(best, edits(qq, w));
        for (let k = qq.length - 1; k <= qq.length + 1 && best > 0; k++)
            if (k > 0 && k < w.length) best = Math.min(best, edits(qq, w.slice(0, k)));
        if (best <= 0) break;
    }
    return best <= budget ? Math.max(0.05, 0.9 - best * 0.3 - t.length * 0.001) : 0;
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

if (typeof module !== "undefined") module.exports = { fold, score, rank, edits };
