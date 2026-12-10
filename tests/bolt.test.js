const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/bolt.js");
const S = require("../lib/segments.js");

const nodes = [[10, 50], [40, 20], [70, 80], [100, 40]];

test("the bolt runs through every node, in order, with jagged points between", () => {
  const p = B.boltPath(nodes, 7, 6, 4);
  assert.deepEqual(p[0], nodes[0]);
  assert.deepEqual(p[p.length - 1], nodes[3]);
  assert.equal(p.length, (nodes.length - 1) * 4 + 1);
  for (let i = 0; i < nodes.length; i++) assert.deepEqual(p[i * 4], nodes[i]);
});

test("the jag stays within `jitter` of the straight segment; same seed, same bolt", () => {
  const p = B.boltPath(nodes, 3, 5, 6);
  for (let s = 0; s < nodes.length - 1; s++) {
    const [ax, ay] = nodes[s], [bx, by] = nodes[s + 1];
    const len = Math.hypot(bx - ax, by - ay);
    for (let k = 1; k < 6; k++) {
      const [x, y] = p[s * 6 + k];
      const d = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
      assert.ok(d <= 5 + 1e-9, "off by " + d);
    }
  }
  assert.deepEqual(B.boltPath(nodes, 3, 5, 6), p);
  assert.notDeepEqual(B.boltPath(nodes, 4, 5, 6), p);
});

test("partial: the front of the bolt at progress t (by length), ending exactly on the path", () => {
  const p = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(B.partial(p, 0), [[0, 0]]);
  assert.deepEqual(B.partial(p, 0.25), [[0, 0], [5, 0]]);
  assert.deepEqual(B.partial(p, 0.75), [[0, 0], [10, 0], [10, 5]]);
  assert.deepEqual(B.partial(p, 1), p);
  assert.deepEqual(B.boltPath([[1, 1]], 1, 5, 4), [[1, 1]]);
});

test("bandMix: the ring follows the same colour band as the bars (c → c2 → c3 → c)", () => {
  assert.deepEqual(S.bandMix(0), { a: 0, b: 1, f: 0 });
  assert.deepEqual(S.bandMix(0.35), { a: 1, b: 2, f: 0 });
  assert.deepEqual(S.bandMix(0.65), { a: 2, b: 0, f: 0 });
  const m = S.bandMix(0.5);
  assert.equal(m.a, 1); assert.equal(m.b, 2); assert.ok(Math.abs(m.f - 0.5) < 1e-9);
  assert.deepEqual(S.bandMix(1), { a: 2, b: 0, f: 1 });
});
