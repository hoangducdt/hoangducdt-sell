const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/textbuf.js");

const at = (l, c) => T.caret(l, c);
const sel = (l1, c1, l2, c2) => ({ a: { l: l1, c: c1 }, h: { l: l2, c: c2 }, x: -1 });
const heads = ks => ks.map(k => [k.h.l, k.h.c]);

test("line ends: one kind is recognised, every line survives", () => {
    for (const [s, eol] of [["a\r\nb\r\n", "\r\n"], ["a\nb", "\n"], ["a\rb", "\r"], ["", "\n"]]) {
        const b = T.create(s);
        assert.equal(b.eol, eol);
        assert.equal(T.text(b), s);
    }
    assert.deepEqual(T.create("a\r\nb\r\nc").lines, ["a", "b", "c"]);
});

test("typing is undone as one step, a pause starts another; saving keeps count", () => {
    const b = T.create("");
    let k = [at(0, 0)];
    k = T.insert(b, k, "a", "type", 0);
    k = T.insert(b, k, "b", "type", 100);
    k = T.insert(b, k, "c", "type", 5000);
    assert.equal(T.text(b), "abc");
    assert.ok(T.dirty(b));
    T.markSaved(b);
    T.insert(b, k, "d", "type", 5100);
    assert.ok(T.dirty(b));
    T.undo(b);
    assert.equal(T.text(b), "abc");
    assert.ok(!T.dirty(b));
    T.undo(b);
    assert.equal(T.text(b), "ab");
    T.undo(b);
    assert.equal(T.text(b), "");
    assert.equal(T.undo(b), null);
    T.redo(b); T.redo(b);
    assert.equal(T.text(b), "abc");
    assert.ok(!T.dirty(b));
    T.insert(b, [at(0, 0)], "", "", 0);
    assert.equal(b.undo.length, 3);
});

test("several carets on one line and over lines", () => {
    const b = T.create("one two\nthree");
    let k = T.insert(b, [at(0, 0), at(0, 3), sel(0, 4, 1, 2)], "X\n");
    assert.deepEqual(b.lines, ["X", "oneX", " X", "ree"]);
    assert.deepEqual(heads(k), [[1, 0], [2, 0], [3, 0]]);
    k = T.undo(b);
    assert.deepEqual(b.lines, ["one two", "three"]);
    assert.equal(k.length, 3);
    T.insert(b, [at(0, 0), at(1, 0)], "1\n2\n");
    assert.deepEqual(b.lines, ["1one two", "2three"], "one pasted line for each caret");
});

test("random edits: the text matches a plain string, undo and redo bring everything back", () => {
    let seed = 7;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const b = T.create("alpha\nbeta gamma\n\n\tdelta\nđếm 漢字");
    const start = T.text(b), off = p => b.lines.slice(0, p.l).reduce((s, l) => s + l.length + 1, 0) + p.c;
    for (let i = 0; i < 400; i++) {
        const some = Array.from({ length: 1 + rnd(3) }, () => {
            const l1 = rnd(b.lines.length), l2 = rnd(b.lines.length);
            return sel(l1, rnd(b.lines[l1].length + 1), l2, rnd(b.lines[l2].length + 1));
        });
        const ks = T.tidy(some), t = ["", "x", "\n", "ab\ncd", "đ"][rnd(5)];
        let want = T.text(b);
        for (const r of ks.map(k => [off(T.from(k)), off(T.to(k))]).sort((p, q) => q[0] - p[0])) want = want.slice(0, r[0]) + t + want.slice(r[1]);
        const n = t.replace(/\n$/, "").split("\n").length;
        if (ks.length > 1 && n === ks.length) continue;
        T.insert(b, ks, t);
        assert.equal(T.text(b), want);
        assert.ok(b.lines.length > 0);
    }
    const end = T.text(b);
    while (T.undo(b)) { assert.ok(b.lines.length > 0); }
    assert.equal(T.text(b), start);
    while (T.redo(b)) { assert.ok(b.lines.length > 0); }
    assert.equal(T.text(b), end);
});

test("moving: surrogates and combining marks are one step, words, smart Home, the wanted column", () => {
    const b = T.create("a😀e\u0301b\n    foo bar\nx\nlong line");
    let k = [at(0, 0)];
    const cols = [];
    for (let i = 0; i < 4; i++) { k = T.move(b, k, "right"); cols.push(k[0].h.c); }
    assert.deepEqual(cols, [1, 3, 5, 6]);
    assert.deepEqual(heads(T.move(b, [at(0, 5)], "left")), [[0, 3]]);
    assert.deepEqual(heads(T.move(b, [at(0, 6)], "right")), [[1, 0]]);
    assert.deepEqual(heads(T.move(b, [at(1, 11)], "wordLeft")), [[1, 8]]);
    assert.deepEqual(heads(T.move(b, [at(1, 4)], "wordRight")), [[1, 8]]);
    assert.deepEqual(heads(T.move(b, [at(1, 9)], "home")), [[1, 4]]);
    assert.deepEqual(heads(T.move(b, [at(1, 4)], "home")), [[1, 0]]);
    k = T.move(b, T.move(b, [at(1, 6)], "down"), "down");
    assert.deepEqual(heads(k), [[3, 6]]);
    assert.deepEqual(heads(T.move(b, [sel(1, 4, 1, 7)], "left")), [[1, 4]]);
    k = T.move(b, [at(1, 4)], "wordRight", true);
    assert.equal(T.copied(b, k), "foo ");
});

test("deleting: words, line ends, two carets that meet", () => {
    const b = T.create("foo bar\nbaz");
    T.erase(b, [at(0, 7)], "wordLeft");
    assert.equal(T.text(b), "foo \nbaz");
    T.erase(b, [at(1, 0)], "left");
    assert.equal(T.text(b), "foo baz");
    const k = T.erase(b, [at(0, 6), at(0, 7)], "wordLeft");
    assert.equal(T.text(b), "foo ");
    assert.equal(k.length, 1);
    assert.equal(T.text(T.create("")), "");
    T.erase(b, [at(0, 0)], "left");
    assert.equal(T.text(b), "foo ");
});

test("column selection and carets on more lines go by what is seen: tabs and wide letters", () => {
    const b = T.create("\tab\n漢字漢字\nx\n    cd");
    assert.equal(T.seen("\tab", 1), 4);
    assert.equal(T.seen("漢字", 2), 4);
    assert.deepEqual([2, 3, 9].map(x => T.unseen("漢字", x)), [1, 2, 2]);
    const k = T.column(b, { l: 0, c: 1 }, { l: 3, c: 6 });
    assert.deepEqual(k.map(x => [x.a.c, x.h.c]), [[1, 3], [2, 3], [1, 1], [4, 6]]);
    T.insert(b, T.column(b, { l: 0, c: 1 }, { l: 3, c: 4 }), "|", "type");
    assert.deepEqual(b.lines, ["\t|ab", "漢字|漢字", "x|", "    |cd"]);
    assert.deepEqual(heads(T.addRow(b, [at(0, 1)], 1)), [[0, 1], [1, 2]]);
});

test("whole lines: copy and cut without a selection, duplicate, move, indent", () => {
    const b = T.create("a\nb\nc");
    assert.equal(T.copied(b, [at(1, 0)]), "b\n");
    T.cut(b, [at(2, 1)]);
    assert.deepEqual(b.lines, ["a", "b"]);
    let k = T.duplicate(b, [at(0, 1)]);
    assert.deepEqual(b.lines, ["a", "a", "b"]);
    assert.deepEqual(heads(k), [[1, 1]]);
    k = T.moveRows(b, [at(2, 0)], -1);
    assert.deepEqual(b.lines, ["a", "b", "a"]);
    assert.deepEqual(heads(k), [[1, 0]]);
    assert.equal(T.moveRows(b, [at(2, 0)], 1).length, 1);
    assert.deepEqual(b.lines, ["a", "b", "a"]);
    k = T.indent(b, [sel(0, 0, 2, 0)]);
    assert.deepEqual(b.lines, ["\ta", "\tb", "a"]);
    b.lines[1] = "      b";
    T.outdent(b, k);
    assert.deepEqual(b.lines, ["a", "  b", "a"]);
});

test("bookmarks follow their lines", () => {
    const b = T.create("a\nb\nc\nd");
    T.toggleMark(b, 2);
    T.toggleMark(b, 0);
    T.insert(b, [at(1, 0)], "x\ny\n");
    assert.deepEqual(b.marks, [0, 4]);
    T.insert(b, [at(4, 1)], "\n");
    assert.deepEqual(b.marks, [0, 4], "a line split after its text keeps its mark");
    T.insert(b, [at(4, 0)], "\n");
    assert.deepEqual(b.marks, [0, 5], "a line pushed down takes its mark along");
    T.undo(b);
    assert.deepEqual(b.marks, [0, 4]);
    T.insert(b, [sel(1, 0, 5, 0)], "");
    assert.deepEqual(b.marks, [0, 1]);
    assert.equal(T.nextMark(b, 0, 1), 1);
    assert.equal(T.nextMark(b, 1, 1), 0);
    assert.equal(T.nextMark(b, 0, -1), 1);
    T.toggleMark(b, 0); T.toggleMark(b, 1);
    assert.equal(T.nextMark(b, 0, 1), -1);
});

test("what is drawn: only the visible part, tabs left out, wide letters on their own", () => {
    assert.deepEqual(T.runs("a\tbc漢d", 0, 100).map(r => [r.x, r.t]), [[0, "a"], [4, "bc"], [6, "漢"], [8, "d"]]);
    assert.deepEqual(T.runs("0123456789", 3, 6).map(r => [r.x, r.t]), [[3, "345"]]);
    const b = T.create("ab\n\ncd");
    assert.deepEqual([0, 1, 2].map(l => T.spans(b, [sel(0, 1, 2, 1)], l)), [[{ x: 1, w: 2 }], [{ x: 0, w: 1 }], [{ x: 0, w: 1 }]]);
});

test("what an input method sees and changes: near text, letters rewritten, every caret, a selection", () => {
    const b = T.create("tieng\ntieng");
    const two = [T.caret(0, 5), T.caret(1, 5)];
    assert.equal(T.near(b, two), "tieng");
    const next = T.retype(b, two, "tieng", "tiếng");
    assert.equal(T.text(b), "tiếng\ntiếng");
    assert.deepEqual(next.map(k => k.h.c), [5, 5]);
    assert.equal(T.retype(b, next, "tiếng", "tiếng"), null);
    const sel = [{ a: { l: 0, c: 0 }, h: { l: 0, c: 5 }, x: -1 }];
    assert.equal(T.near(b, sel), "");
    T.retype(b, sel, "", "a");
    assert.equal(T.text(b), "a\ntiếng");
    assert.equal(T.near(T.create("x".repeat(100)), [T.caret(0, 100)]).length, 48);
    const smile = T.create("😀".repeat(30) + "a");
    assert.ok(!/^[\udc00-\udfff]/.test(T.near(smile, [T.caret(0, 61)])));
});

test("mixed line ends come back byte for byte, and the caret never stands after a lone CR", () => {
    const t = "a\r\nb\nc\r\n";
    const b = T.create(t);
    assert.deepEqual([b.mixed, T.text(b)], [true, t]);
    assert.deepEqual(T.move(b, [T.caret(0, 0)], "end")[0].h, { l: 0, c: 1 });
    assert.deepEqual(T.move(b, [T.caret(0, 1)], "right")[0].h, { l: 1, c: 0 });
    T.insert(b, [T.caret(0, 1)], "x");
    assert.equal(T.text(b), "ax\r\nb\nc\r\n");
    T.setEol(b, "\r\n");
    assert.deepEqual([T.text(b), b.mixed, T.dirty(b)], ["ax\r\nb\r\nc\r\n", false, true]);
    assert.equal(T.create("a\rb\r").eol, "\r");
});

test("wrapped rows: breaks at spaces, carets go up and down by row, layout and walk agree", () => {
    const b = T.create("một hai ba bốn năm\nngắn\n" + "x".repeat(25));
    assert.deepEqual(T.breaks(b.lines[0], 8).map(r => r.c), [0, 8, 15]);
    assert.deepEqual(T.breaks(b.lines[2], 10).map(r => r.c), [0, 10, 20]);
    const rows = T.layout(b, { l: 0, n: 1 }, 5, 8);
    assert.deepEqual(rows.map(r => [r.l, r.n]), [[0, 1], [0, 2], [1, 0], [2, 0], [2, 1]]);
    assert.deepEqual(T.walk(b, { l: 0, n: 1 }, 3, 8), { l: 2, n: 0, left: 0 });
    assert.deepEqual(T.walk(b, { l: 2, n: 0 }, -3, 8), { l: 0, n: 1, left: 0 });
    let k = T.move(b, [T.caret(0, 1)], "down", false, 0, 8);
    assert.deepEqual(k[0].h, { l: 0, c: 9 });
    k = T.move(b, T.move(b, k, "down", false, 0, 8), "down", false, 0, 8);
    assert.deepEqual(k[0].h, { l: 1, c: 1 });
    assert.deepEqual(T.move(b, [T.caret(0, 9)], "home", false, 0, 8)[0].h, { l: 0, c: 8 });
});

test("folds: by indentation, skipped by rows, follow edits above, open when edited inside", () => {
    const b = T.create("top\nif x {\n  a\n\n  b\n}\nend");
    assert.deepEqual([T.canFold(b, 0), T.canFold(b, 1), T.foldEnd(b, 1)], [false, true, 5]);
    T.toggleFold(b, 1);
    assert.deepEqual(T.layout(b, { l: 0, n: 0 }, 9).map(r => r.l), [0, 1, 6]);
    assert.deepEqual(T.walk(b, { l: 6, n: 0 }, -1), { l: 1, n: 0, left: 0 });
    assert.deepEqual(T.move(b, [T.caret(1, 0)], "down")[0].h, { l: 6, c: 0 });
    T.insert(b, [T.caret(0, 0)], "new\n");
    assert.deepEqual(b.folds, [{ a: 2, b: 6 }]);
    T.insert(b, [T.caret(2, 0)], "w");
    assert.equal(b.folds.length, 1);
    T.insert(b, [T.caret(3, 0)], "w");
    assert.equal(b.folds.length, 0);
    T.foldAll(b);
    assert.ok(T.unfoldAt(b, 4) && !T.unfoldAt(b, 4));
});

test("rewriting rows keeps the last empty line and does nothing when nothing changes", () => {
    const b = T.create("b\na\n");
    assert.equal(T.rewrite(b, [T.caret(0, 0)], l => l.slice()), null);
    T.rewrite(b, [T.caret(0, 0)], l => l.slice().sort());
    assert.equal(T.text(b), "a\nb\n");
    T.undo(b);
    assert.equal(T.text(b), "b\na\n");
    T.replaceEach(b, [T.caret(0, 0), T.caret(1, 0)], (t, i) => t.toUpperCase() + i, true);
    assert.equal(T.text(b), "B0\nA1\n");
    T.dropRows(b, [T.caret(0, 1)]);
    assert.equal(T.text(b), "A1\n");
});

test("brackets find their partner; hidden characters are drawn apart from the text", () => {
    const b = T.create("f(a[1],\n (b))");
    assert.deepEqual(T.bracket(b, { l: 0, c: 1 }), [{ l: 0, c: 1 }, { l: 1, c: 4 }]);
    assert.deepEqual(T.bracket(b, { l: 1, c: 5 }), [{ l: 1, c: 4 }, { l: 0, c: 1 }]);
    assert.deepEqual(T.bracket(T.create("a"), { l: 0, c: 0 }), []);
    const r = T.runs("a b\tc", 0, 99, null, true);
    assert.deepEqual(r.map(x => [x.x, x.t, !!x.faint]), [[0, "a b", false], [4, "c", false], [1, "·", true], [3, "→", true]]);
});

test("a drawn stretch never starts with a space: styled text would drop it", () => {
    assert.deepEqual(T.runs("  a \u2014 b", 0, 99).map(r => [r.x, r.c, r.t]), [[2, 2, "a "], [4, 4, "\u2014"], [6, 6, "b"]]);
});

test("folding everything matches folding each block by hand, and finding a fold does not walk the list", () => {
    const text = "a {\n    b\n\n    c {\n        d\n    }\n}\n\nplain\nplain\ne {\n    f\n}\n    g\n        h\ni";
    const b = T.create(text), slow = [];
    for (let l = 0; l < b.lines.length; l++) { if (!T.canFold(b, l)) continue; const to = T.foldEnd(b, l); slow.push({ a: l, b: to }); l = to; }
    T.foldAll(b);
    assert.ok(slow.length >= 2);
    assert.deepEqual(b.folds, slow);
    for (let l = 0; l < b.lines.length; l++) assert.deepEqual(T.foldOver(b, l), slow.find(f => l > f.a && l <= f.b) || null);
});

test("cutting selections leaves the text beside an empty caret alone", () => {
    const b = T.create("abc def"), k = T.cut(b, [caretAt(0, 4), { a: { l: 0, c: 0 }, h: { l: 0, c: 3 }, x: -1 }]);
    assert.deepEqual(b.lines, [" def"]);
    assert.equal(k.length, 2);
});

test("a caret never stands inside a surrogate pair", () => {
    const b = T.create("\u{1f600}x");
    T.insert(b, T.clamp(b, [caretAt(0, 1)]), "!");
    assert.equal(T.text(b), "!\u{1f600}x");
});
function caretAt(l, c) { return { a: { l, c }, h: { l, c }, x: -1 }; }

test("rows with a mark: drop, keep, fill, flip; also at the end of the text", () => {
    const make = m => { const b = T.create("a\nb\nc\nd"); b.marks = m; return b; };
    const run = (m, fn) => { const b = make(m); fn(b); const got = T.text(b); T.undo(b); assert.equal(T.text(b), "a\nb\nc\nd"); return got; };
    const at = [T.caret(0, 0)];
    assert.deepEqual([run([1, 3], b => T.dropMarked(b, at)), run([1, 2], b => T.dropMarked(b, at, true)), run([2, 3], b => T.dropMarked(b, at)), run([0, 3], b => T.dropMarked(b, at)), run([0, 2], b => T.dropMarked(b, at, true)), run([0, 1, 2, 3], b => T.dropMarked(b, at))], ["a\nc", "b\nc", "a\nb", "b\nc", "a\nc", ""]);
    assert.equal(run([1, 3], b => T.fillMarked(b, at, "x\ny\n")), "a\nx\ny\nc\nx\ny");
    const b = make([1]);
    T.flipMarks(b);
    assert.deepEqual([b.marks, T.markedText(b)], [[0, 2, 3], "a\nc\nd\n"]);
});

test("coloured words follow the text and go when it is changed", () => {
    const b = T.create("one two\none two"), w = (l, a, z) => ({ a: { l, c: a }, b: { l, c: z } });
    T.tint(b, [w(0, 0, 3), w(1, 0, 3)], 1);
    T.tint(b, [w(1, 4, 7)], 2);
    T.insert(b, [T.caret(0, 0)], "x\ny ");
    assert.deepEqual(b.tints.map(t => [t.n, T.textIn(b, t.a, t.b)]), [[1, "one"], [1, "one"], [2, "two"]]);
    assert.deepEqual([T.tintsOn(b, 2).length, T.tintText(b, 1), T.nextTint(b, { l: 1, c: 3 }, 1, 1).a.l, T.nextTint(b, { l: 1, c: 0 }, 2, -1).a.l], [2, "one\none", 2, 2]);
    T.insert(b, [T.caret(2, 1)], "!");
    assert.deepEqual(b.tints.map(t => t.a.l), [1, 2]);
    T.tint(b, [w(1, 1, 4)], 3);
    assert.deepEqual(b.tints.map(t => t.n), [3, 2]);
    T.untint(b, 0);
    assert.equal(b.tints.length, 0);
});

test("changed rows: not saved, saved, and none after undoing everything", () => {
    const b = T.create("a\nb\nc");
    T.insert(b, [T.caret(1, 0)], "x");
    assert.deepEqual([b.fresh, b.stale], [[1], []]);
    T.markSaved(b); T.keepNews(b);
    T.insert(b, [T.caret(0, 0)], "n\n");
    assert.deepEqual([b.fresh, b.stale, T.news(b)], [[0, 1], [2], [0, 1, 2]]);
    T.undo(b);
    assert.deepEqual([b.fresh, b.stale], [[], [1]]);
});

test("folding by depth, hiding rows, blank rows, the brackets around a place", () => {
    const b = T.create("a\n  b\n    c\n  d\n    e\nf\n  g");
    T.foldLevel(b, 1);
    assert.deepEqual(b.folds, [{ a: 0, b: 4 }, { a: 5, b: 6 }]);
    T.foldLevel(b, 2);
    assert.deepEqual(b.folds, [{ a: 1, b: 2 }, { a: 3, b: 4 }]);
    T.unfoldLevel(b, 2);
    T.hide(b, [{ a: { l: 2, c: 0 }, h: { l: 3, c: 1 }, x: -1 }]);
    assert.deepEqual(b.folds, [{ a: 1, b: 3 }]);
    const c = T.create("x\ny");
    assert.deepEqual(T.blankRow(c, [T.caret(0, 1)], true).map(k => k.h.l), [1]);
    assert.deepEqual(T.blankRow(c, [T.caret(0, 1)], false).map(k => k.h.l), [0]);
    assert.equal(T.text(c), "\nx\n\ny");
    const d = T.create("f(a, [b], c)");
    assert.deepEqual(T.enclosing(d, { l: 0, c: 10 }), [{ l: 0, c: 1 }, { l: 0, c: 11 }]);
    assert.deepEqual(T.enclosing(d, { l: 0, c: 1 }), []);
});

test("indent with spaces goes to the next stop", t => {
    t.after(() => T.setTab(4));
    T.setTab(2);
    const b = T.create("abc\n    d");
    T.indent(b, [T.caret(0, 1)], true);
    T.outdent(b, [T.caret(1, 0)]);
    assert.equal(T.text(b), "a bc\n  d");
});
