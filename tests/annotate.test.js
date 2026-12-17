"use strict";
// Screenshot annotation (6.134.1): shapes in the image's own coordinates, an undo / redo history, the
// image fitted to the screen, the output file next to the original.
const test = require("node:test");
const assert = require("node:assert");
const A = require("../lib/annotate.js");

test("begin / drag / finish: a box from two corners; a drag too short is dropped", () => {
    let d = A.begin("box", { x: 10, y: 20 }, { color: "#f00", width: 4 });
    d = A.drag(d, { x: 50, y: 5 });
    assert.deepEqual(A.finish(d), { kind: "box", color: "#f00", width: 4, x1: 10, y1: 20, x2: 50, y2: 5 });
    assert.equal(A.finish(A.drag(A.begin("arrow", { x: 0, y: 0 }, {}), { x: 2, y: 1 })), null);
});

test("pen: every point kept (a point closer than 1.5 px to the last is skipped)", () => {
    let d = A.begin("pen", { x: 0, y: 0 }, { color: "#000", width: 3 });
    for (const p of [{ x: 0.5, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 2 }]) d = A.drag(d, p);
    const s = A.finish(d);
    assert.deepEqual(s.points, [0, 0, 5, 0, 10, 2]);
});

test("text: kept with its text; empty text is nothing", () => {
    assert.deepEqual(A.textShape({ x: 3, y: 4 }, " hi ", { color: "#fff", width: 2 }), { kind: "text", color: "#fff", width: 2, x1: 3, y1: 4, text: "hi", size: 28 });
    assert.equal(A.textShape({ x: 3, y: 4 }, "  ", {}), null);
});

test("history: add, undo, redo; a new shape drops what could be redone", () => {
    let h = A.history();
    h = A.add(h, { kind: "box", n: 1 });
    h = A.add(h, { kind: "box", n: 2 });
    h = A.undo(h);
    assert.deepEqual(h.shapes.map(s => s.n), [1]);
    assert.equal(A.canRedo(h), true);
    h = A.redo(h);
    assert.deepEqual(h.shapes.map(s => s.n), [1, 2]);
    h = A.undo(A.undo(h));
    assert.equal(A.canUndo(h), false);
    assert.deepEqual(A.undo(h), h);
    h = A.add(A.redo(h), { kind: "box", n: 3 });
    assert.deepEqual(h.shapes.map(s => s.n), [1, 3]);
    assert.equal(A.canRedo(h), false);
});

test("arrowHead: two points behind the tip, symmetric, sized by the line width", () => {
    const [l, r] = A.arrowHead(0, 0, 100, 0, 4);
    assert.ok(l.x < 100 && r.x < 100);
    assert.equal(Math.round(l.x), Math.round(r.x));
    assert.equal(Math.round(l.y), -Math.round(r.y));
    const big = A.arrowHead(0, 0, 100, 0, 12)[0];
    assert.ok(100 - big.x > 100 - l.x);
});

test("fit: the image inside the area (never enlarged), centred; screen ↔ image points", () => {
    const f = A.fit(4000, 2000, 1000, 800);
    assert.equal(f.scale, 0.25);
    assert.deepEqual([f.x, f.y, f.w, f.h], [0, 150, 1000, 500]);
    assert.deepEqual(A.toImage(f, { x: 500, y: 400 }), { x: 2000, y: 1000 });
    assert.equal(A.fit(400, 300, 1000, 800).scale, 1);
});

test("outName: <name>-chu-thich.png next to the original", () => {
    assert.equal(A.outName("/p/Screenshots/shot 1.png"), "/p/Screenshots/shot 1-chu-thich.png");
    assert.equal(A.outName("/p/a.jpg"), "/p/a-chu-thich.png");
    assert.equal(A.outName("/p/noext"), "/p/noext-chu-thich.png");
});

test("styleFor: widths and text size are what the user sees on screen, in the picture's own pixels", () => {
    const s = A.styleFor("#ff0000", 1, 0.5);   // picture shown at half size
    assert.equal(s.width, A.WIDTHS[1] * 2);
    assert.equal(s.size, A.textSize(A.WIDTHS[1]) * 2);
    const t = A.textShape({ x: 1, y: 2 }, "hi", s);
    assert.equal(t.size, s.size);
    assert.equal(A.styleFor("#fff", 0, 1).width, A.WIDTHS[0]);
    assert.equal(A.styleFor("#fff", 9, 0).width, A.WIDTHS[A.WIDTHS.length - 1]);   // bad index / scale: clamped, no NaN
});
