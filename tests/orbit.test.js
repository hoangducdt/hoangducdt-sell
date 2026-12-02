const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/orbit.js");

test("orbits are circles: every satellite sits at the same distance from the core", () => {
  const r = O.ringRadius(600, 380, 56, 18);
  for (let i = 0; i < 7; i++) {
    const p = O.place(300, 190, r, 0.3, i, 7);
    assert.ok(Math.abs(Math.hypot(p.x - 300, p.y - 190) - r) < 1e-9);
  }
});

test("the ring fits the shorter side, leaving room for the planet and its label", () => {
  assert.equal(O.ringRadius(600, 380, 56, 18), 380 / 2 - 28 - 18);
  assert.equal(O.ringRadius(300, 500, 40, 10), 300 / 2 - 20 - 10);
  assert.equal(O.ringRadius(10, 10, 56, 18), 0);         // never negative
});

test("satellites are spread evenly; depth is 1 at the front (bottom), 0 at the back", () => {
  const a = O.place(0, 0, 100, 0, 0, 4), b = O.place(0, 0, 100, 0, 1, 4);
  assert.ok(Math.abs(b.a - a.a - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(O.place(0, 0, 100, Math.PI / 2, 0, 1).depth - 1) < 1e-9);
  assert.ok(Math.abs(O.place(0, 0, 100, -Math.PI / 2, 0, 1).depth) < 1e-9);
  assert.equal(O.place(0, 0, 100, 0, 0, 0).a, 0);         // empty orbit: no division by zero
});

test("wave edge: r(θ) = R + amp·sin(k·θ + phase), closed", () => {
  const pts = O.wavePoints(50, 50, 40, 3, 6, 0, 60);
  assert.equal(pts.length, 61);
  assert.deepEqual(pts[0].map(v => Math.round(v * 1e6)), pts[60].map(v => Math.round(v * 1e6)));
  for (let i = 0; i <= 60; i++) {
    const d = Math.hypot(pts[i][0] - 50, pts[i][1] - 50);
    assert.ok(d >= 37 - 1e-9 && d <= 43 + 1e-9);
  }
});

test("rings: satellites shared out evenly over two rings, the inner one first (audit-free UI rule)", () => {
    assert.deepEqual(O.rings(5), { inner: 3, outer: 2 });
    assert.deepEqual(O.ringSlot(0, 5), { ring: 0, index: 0, count: 3 });
    assert.deepEqual(O.ringSlot(3, 5), { ring: 1, index: 0, count: 2 });
    assert.deepEqual(O.ringSlot(4, 5), { ring: 1, index: 1, count: 2 });
    assert.deepEqual(O.rings(1), { inner: 1, outer: 0 });
});

test("linkPoints: a wavy line between two circle edges (not their centres), ends on both", () => {
    const pts = O.linkPoints(0, 0, 40, 200, 0, 20, 6, 4, 0, 40);
    assert.ok(Math.abs(pts[0][0] - 40) < 1e-9 && Math.abs(pts[0][1]) < 1e-9);
    assert.ok(Math.abs(pts[pts.length - 1][0] - 180) < 1e-9 && Math.abs(pts[pts.length - 1][1]) < 1e-9);
    assert.ok(pts.some(p => Math.abs(p[1]) > 1));                  // it waves
    assert.equal(O.linkPoints(0, 0, 50, 60, 0, 20, 6, 4, 0, 40).length, 0);   // circles overlap: no line
});

// A ring is drawn only when something orbits on it: no app playing sound → no empty outer ring.
test("usedRings: only the rings with planets", () => {
    const O = require("../lib/orbit.js");
    assert.deepEqual(O.usedRings([[100, 3], [60, 2]]), [100, 60]);
    assert.deepEqual(O.usedRings([[100, 0], [60, 2]]), [60]);
    assert.deepEqual(O.usedRings([[100, 0], [60, 0]]), []);
});

test("sound orbit draws only used rings", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../modules/network/NetworkPopup.qml", "utf8");
    assert.match(s, /model: Orbit\.usedRings\(\[\[audioArea\.rO, win\.appOrbit\.length\], \[audioArea\.rI, win\.devOrbit\.length\]\]\)/);
});
