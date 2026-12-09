const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/widgetedit.js");
const W = require("../lib/widgets.js");
const LL = require("../sddm/hoangducdt/layout.js");

const R = { x: 100, y: 200, w: 300, h: 150 };

test("move: shifts the top-left, keeps the size", () => {
    assert.deepEqual(E.move(R, 13, -7), { x: 113, y: 193, w: 300, h: 150 });
});

test("resize: bottom-right corner, top-left stays, never under the minimum", () => {
    assert.deepEqual(E.resize(R, 20, 10, 48), { x: 100, y: 200, w: 320, h: 160 });
    assert.deepEqual(E.resize(R, -1000, -1000, 48), { x: 100, y: 200, w: 48, h: 48 });
    assert.deepEqual(E.resize(R, -1000, 0, { w: 60, h: 30 }), { x: 100, y: 200, w: 60, h: 150 });
});

test("resize with aspect: grows both sides by the same factor, minimum kept", () => {
    const r = E.resize(R, 300, 0, 48, true);
    assert.equal(r.w, 600);
    assert.equal(r.h, 300);
    const s = E.resize(R, -1000, 0, 48, true);
    assert.ok(s.w >= 48 && s.h >= 48);
    assert.ok(Math.abs(s.w / s.h - 2) < 1e-9);
});

test("snapRect: every edge on the grid, size at least one cell", () => {
    assert.deepEqual(E.snapRect({ x: 13, y: 11, w: 2, h: 101 }, 8), { x: 16, y: 8, w: 8, h: 104 });
    assert.deepEqual(E.snapRect({ x: -5, y: 3, w: 30, h: 30 }, 10), { x: 0, y: 0, w: 30, h: 30 });
});

test("clamp: on screen, between the minimum and the screen size", () => {
    assert.deepEqual(E.clamp({ x: -10, y: 900, w: 5000, h: 10 }, 1920, 1080, 48), { x: 0, y: 900, w: 1920, h: 48 });
    assert.deepEqual(E.clamp({ x: 1900, y: 1070, w: 100, h: 100 }, 1920, 1080, 48), { x: 1820, y: 980, w: 100, h: 100 });
});

test("finish = what the desktop editor commits (snap, then clampRect)", () => {
    let seed = 7;
    const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed % 1000) / 1000 * (b - a); };
    for (let i = 0; i < 500; i++) {
        const r = { x: rnd(-300, 2200), y: rnd(-300, 1300), w: rnd(-50, 2500), h: rnd(-50, 1400) };
        const old = W.clampRect({ x: W.snap(r.x), y: W.snap(r.y), w: W.snap(r.w), h: W.snap(r.h) }, 1920, 1080);
        assert.deepEqual(E.finish(r, 1920, 1080, { grid: 8, min: W.MIN }), old, JSON.stringify(r));
    }
});

test("finish with aspect: snapped position, ratio kept, scaled down to fit the screen", () => {
    const r = E.finish({ x: 13, y: 11, w: 4000, h: 2000 }, 1920, 1080, { grid: 8, min: 48, aspect: true });
    assert.ok(r.w <= 1920 && r.h <= 1080);
    assert.ok(Math.abs(r.w / r.h - 2) < 0.02);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1920 && r.y + r.h <= 1080);
    const s = E.finish({ x: 13, y: 11, w: 300, h: 150 }, 1920, 1080, { grid: 8, min: 48, aspect: true });
    assert.deepEqual(s, { x: 16, y: 8, w: 300, h: 150 });
});

test("finish without snap: only clamped", () => {
    assert.deepEqual(E.finish({ x: 13, y: 11, w: 301, h: 151 }, 1920, 1080, { grid: 8, min: 48, snap: false }), { x: 13, y: 11, w: 301, h: 151 });
});

test("toFrac / toPx: anchor = centre, left edge or right edge (layout.js x, y)", () => {
    assert.deepEqual(E.toFrac({ x: 0, y: 0, w: 1920, h: 1080 }, 1920, 1080), { x: 0.5, y: 0.5, w: 1, h: 1 });
    assert.equal(E.toFrac(R, 1000, 1000, "left").x, 0.1);
    assert.equal(E.toFrac(R, 1000, 1000, "right").x, 0.4);
    assert.deepEqual(E.toPx({ x: 0.4, y: 0.275, w: 0.3, h: 0.15 }, 1000, 1000, "right"), R);
});

test("px → fraction → px round trip: no drift, any screen, any align", () => {
    const screens = [[1920, 1080], [3440, 1440], [2560, 1440], [1366, 768], [1280, 1024]];
    for (const [SW, SH] of screens)
        for (const a of [undefined, "left", "center", "right"])
            for (let x = 0; x < SW - 300; x += 97)
                for (let w = 48; w < 600; w += 61) {
                    const r = { x, y: (x * 7) % (SH - 200), w, h: 48 + (w * 3) % 150 };
                    assert.deepEqual(E.toPx(E.toFrac(r, SW, SH, a), SW, SH, a), r, `${SW}x${SH} ${a} ${JSON.stringify(r)}`);
                }
});

test("fraction → px → fraction is stable: repeated edits do not creep", () => {
    let f = { x: 0.3333333, y: 0.6666667, w: 0.1234567, h: 0.0987654 };
    const once = E.toFrac(E.toPx(f, 1920, 1080), 1920, 1080);
    for (let i = 0; i < 50; i++) f = E.toFrac(E.toPx(f, 1920, 1080), 1920, 1080);
    assert.deepEqual(f, once);
});

test("toFrac agrees with what the lock screen draws (layout.js place)", () => {
    for (const a of [undefined, "left", "right"])
        for (const r of [{ x: 0, y: 0, w: 420, h: 200 }, { x: 733, y: 411, w: 361, h: 93 }, { x: 1500, y: 880, w: 420, h: 200 }]) {
            const f = E.toFrac(r, 1920, 1080, a);
            const wd = { type: "clock", x: f.x, y: f.y, w: f.w, h: f.h, opts: a ? { align: a } : {} };
            const p = LL.place(wd, 1920, 1080, f.w * 1920, f.h * 1080);
            assert.deepEqual({ x: p.x, y: p.y }, { x: r.x, y: r.y }, `${a} ${JSON.stringify(r)}`);
        }
});

test("bad input: no NaN out", () => {
    const r = E.finish({ x: NaN, y: undefined, w: "a", h: null }, 1920, 1080, { grid: 8, min: 48 });
    for (const k of ["x", "y", "w", "h"]) assert.ok(Number.isFinite(r[k]), k);
    const f = E.toFrac(R, 0, 0);
    for (const k of ["x", "y", "w", "h"]) assert.ok(Number.isFinite(f[k]), k);
});
