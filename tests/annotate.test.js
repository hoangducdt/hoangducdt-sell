"use strict";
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

test("SAVE_SH: a picture from the runtime folder (the clipboard) is saved under Pictures/Screenshots, not in a folder gone at shutdown; others next to the original", () => {
    const { execFileSync } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "annsave-"));
    try {
        fs.mkdirSync(path.join(d, "run")); fs.mkdirSync(path.join(d, "pics"));
        const run = (p, rt) => execFileSync("sh", ["-c", A.SAVE_SH, "sh", A.outName(p), rt], { encoding: "utf8", env: { ...process.env, HOME: d, XDG_PICTURES_DIR: "", PATH: "/usr/bin:/bin" } });
        assert.equal(run(path.join(d, "run", "sell-clip-7.png"), path.join(d, "run")), path.join(d, "Pictures", "Screenshots", "sell-clip-7-chu-thich.png"));
        assert.ok(fs.statSync(path.join(d, "Pictures", "Screenshots")).isDirectory());
        assert.equal(run(path.join(d, "pics", "a.png"), path.join(d, "run")), path.join(d, "pics", "a-chu-thich.png"));
        fs.writeFileSync(path.join(d, "pics", "a-chu-thich.png"), "");
        assert.equal(run(path.join(d, "pics", "a.png"), path.join(d, "run")), path.join(d, "pics", "a-chu-thich (1).png"), "never over an earlier one");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    const w = fs.readFileSync(path.join(__dirname, "../modules/annotate/Annotate.qml"), "utf8");
    assert.match(w, /\["sh", "-c", A\.SAVE_SH, "sh", A\.outName\(win\.file\), Paths\.runtimeDir\]/);
});

test("outName: <name>-chu-thich.png next to the original", () => {
    assert.equal(A.outName("/p/Screenshots/shot 1.png"), "/p/Screenshots/shot 1-chu-thich.png");
    assert.equal(A.outName("/p/a.jpg"), "/p/a-chu-thich.png");
    assert.equal(A.outName("/p/noext"), "/p/noext-chu-thich.png");
});

test("styleFor: widths and text size are what the user sees on screen, in the picture's own pixels", () => {
    const s = A.styleFor("#ff0000", 1, 0.5);
    assert.equal(s.width, A.WIDTHS[1] * 2);
    assert.equal(s.size, A.textSize(A.WIDTHS[1]) * 2);
    const t = A.textShape({ x: 1, y: 2 }, "hi", s);
    assert.equal(t.size, s.size);
    assert.equal(A.styleFor("#fff", 0, 1).width, A.WIDTHS[0]);
    assert.equal(A.styleFor("#fff", 9, 0).width, A.WIDTHS[A.WIDTHS.length - 1]);
});

test("rectOf: a dragged rectangle, either direction, clamped to the picture, whole pixels", () => {
    assert.deepEqual(A.rectOf({ x1: 50, y1: 80, x2: 10.4, y2: 20.6 }, 100, 100), { x: 10, y: 21, w: 40, h: 59 });
    assert.deepEqual(A.rectOf({ x1: -20, y1: -5, x2: 300, y2: 40 }, 200, 100), { x: 0, y: 0, w: 200, h: 40 });
});

test("finish: a blur / crop needs some width AND height (a thin line is a click)", () => {
    const thin = A.drag(A.begin("crop", { x: 0, y: 0 }), { x: 200, y: 2 });
    assert.equal(A.finish(thin), null);
    const ok = A.finish(A.drag(A.begin("blur", { x: 0, y: 0 }), { x: 30, y: 20 }));
    assert.equal(ok.kind, "blur");
});

test("cropOf: the last crop in the history, or the whole picture", () => {
    let h = A.history();
    assert.deepEqual(A.cropOf(h, 800, 500), { x: 0, y: 0, w: 800, h: 500 });
    h = A.add(h, A.finish(A.drag(A.begin("crop", { x: 10, y: 10 }), { x: 110, y: 60 })));
    h = A.add(h, A.finish(A.drag(A.begin("arrow", { x: 0, y: 0 }), { x: 50, y: 50 })));
    h = A.add(h, A.finish(A.drag(A.begin("crop", { x: 700, y: 400 }), { x: 900, y: 600 })));
    assert.deepEqual(A.cropOf(h, 800, 500), { x: 700, y: 400, w: 100, h: 100 });
    assert.deepEqual(A.cropOf(A.undo(h), 800, 500), { x: 10, y: 10, w: 100, h: 50 });
    const out = A.add(A.history(), { kind: "crop", x1: 900, y1: 600, x2: 1000, y2: 700 });
    assert.deepEqual(A.cropOf(out, 800, 500), { x: 0, y: 0, w: 800, h: 500 });
    assert.equal(A.isCropped(A.cropOf(h, 800, 500), 800, 500), true);
    assert.equal(A.isCropped(A.cropOf(A.history(), 800, 500), 800, 500), false);
});

test("pixelGrid: big square cells, at least 1×1, the same look for small and large regions", () => {
    const g = A.pixelGrid(400, 100);
    assert.ok(g.cell >= 8);
    assert.equal(g.w, Math.ceil(400 / g.cell));
    assert.equal(g.h, Math.ceil(100 / g.cell));
    const t = A.pixelGrid(3, 2);
    assert.ok(t.w >= 1 && t.h >= 1);
});

test("LATEST_SH: the newest screenshot of the folders given, else nothing (exit 1)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "annot-"));
    try {
        const shots = path.join(d, "Screenshots"); fs.mkdirSync(shots);
        const env = { PATH: process.env.PATH, HOME: d };
        const run = () => cp.spawnSync("sh", ["-c", A.LATEST_SH, "sh", d, shots, path.join(d, "none")], { env, encoding: "utf8" });
        let r = run();
        assert.equal(r.status, 1); assert.equal(r.stdout, "");
        fs.writeFileSync(path.join(shots, "a.png"), "x"); fs.utimesSync(path.join(shots, "a.png"), 1000, 1000);
        fs.writeFileSync(path.join(shots, "b c.png"), "x");
        r = run();
        assert.equal(r.status, 0); assert.equal(r.stdout, path.join(shots, "b c.png"));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
