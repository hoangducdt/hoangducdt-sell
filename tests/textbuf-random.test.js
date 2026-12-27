const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/textbuf.js");
const X = require("../lib/edittools.js");
const D = require("../lib/editdiff.js");

const PIECES = ["a", " ", "\t", "foo", "{", "}", "  ", "é", "中", "😀", "\n", "\n\n", "x{\n    y\n}\n", "\r\n", "<b>", "e\u0301"];
function source(seed) {
    const n = max => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 0x80000000 * max); };
    const text = max => { let s = ""; for (let i = n(max + 1); i > 0; i--) s += PIECES[n(PIECES.length)]; return s; };
    const spot = b => { const l = n(b.lines.length); return { l, c: n(T.end(b.lines[l]) + 1) }; };
    return { n, text, carets: b => T.tidy(Array.from({ length: 1 + n(3) }, () => ({ a: spot(b), h: spot(b), x: -1 }))) };
}
const OPS = [
    (b, k, r, i) => T.insert(b, k, r.text(3), r.n(2) ? "type" : "paste", i * r.n(900)),
    (b, k) => T.newline(b, k),
    (b, k, r, i) => T.erase(b, k, ["left", "right", "wordLeft", "wordRight"][r.n(4)], i * 500),
    (b, k) => T.cut(b, k),
    (b, k) => T.indent(b, k),
    (b, k) => T.outdent(b, k),
    (b, k) => T.duplicate(b, k),
    (b, k, r) => T.moveRows(b, k, r.n(2) ? 1 : -1),
    (b, k, r) => { const names = Object.keys(X.LINES); return T.rewrite(b, k, X.LINES[names[r.n(names.length)]]); },
    (b, k, r) => { T.toggleFold(b, r.n(b.lines.length)); return k; },
    b => { T.foldAll(b); return null; },
    b => T.undo(b),
    b => T.redo(b)
];

test("random edits on random text: carets and folds stay inside, and undoing everything gives the first text back", () => {
    for (let round = 0; round < 1500; round++) {
        const r = source(round + 1), first = r.text(40).replace(/\n/g, () => ["\n", "\r\n", "\r"][round % 4 ? 0 : r.n(3)]);
        const b = T.create(first), why = "round " + round;
        assert.equal(T.text(b), first, why);
        let k = r.carets(b);
        for (let i = 0; i < 12; i++) {
            const next = OPS[r.n(OPS.length)](b, k, r, i);
            k = T.clamp(b, next && next.length ? next : k);
            for (const p of k.flatMap(c => [c.a, c.h])) assert.ok(p.l >= 0 && p.l < b.lines.length && p.c >= 0 && p.c <= b.lines[p.l].length, why);
            b.folds.forEach((f, j) => assert.ok(f.a >= 0 && f.b > f.a && f.b < b.lines.length && (!j || f.a > b.folds[j - 1].b), why));
            T.layout(b, { l: 0, n: 0 }, 30, 20);
        }
        while (T.undo(b)) continue;
        assert.equal(T.text(b), first, why);
    }
});

test("random texts compared: every line outside the differences is the same on both sides", () => {
    for (let round = 0; round < 1500; round++) {
        const r = source(round + 9000), p = r.text(20).split("\n"), q = r.text(20).split("\n");
        let i = 0, j = 0;
        for (const h of D.hunks(p, q).concat({ a: p.length, b: q.length, an: 0, bn: 0 })) {
            while (i < h.a) assert.equal(p[i++], q[j++], "round " + round);
            assert.equal(j, h.b, "round " + round);
            i += h.an;
            j += h.bn;
        }
    }
});
