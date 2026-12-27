const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/textbuf.js");

const at = (l, c) => T.caret(l, c);
const sel = (l1, c1, l2, c2) => ({ a: { l: l1, c: c1 }, h: { l: l2, c: c2 }, x: -1 });
const heads = ks => ks.map(k => [k.h.l, k.h.c]);

test("line ends: the first one decides, every line survives", () => {
    for (const [s, eol] of [["a\r\nb\r\n", "\r\n"], ["a\nb", "\n"], ["a\rb", "\r"], ["", "\n"]]) {
        const b = T.create(s);
        assert.equal(b.eol, eol);
        assert.equal(T.text(b), s);
    }
    assert.deepEqual(T.create("a\r\nb\nc").lines, ["a", "b", "c"]);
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
    k = T.insert(b, k, "d", "type", 5100);
    assert.ok(T.dirty(b));
    k = T.undo(b);
    assert.equal(T.text(b), "abc");
    assert.ok(!T.dirty(b));
    k = T.undo(b);
    assert.equal(T.text(b), "ab");
    k = T.undo(b);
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
    let k = T.cut(b, [at(2, 1)]);
    assert.deepEqual(b.lines, ["a", "b"]);
    k = T.duplicate(b, [at(0, 1)]);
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
