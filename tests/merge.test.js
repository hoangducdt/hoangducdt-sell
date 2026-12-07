const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/merge.js");

test("deepMerge keeps defaults missing from override", () => {
  const r = M.deepMerge({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 9 } });
  assert.deepEqual(r, { a: 1, b: { c: 9, d: 3 } });
});

test("deepMerge replaces arrays instead of merging", () => {
  assert.deepEqual(M.deepMerge({ l: [1, 2, 3] }, { l: [4] }), { l: [4] });
});

test("deepMerge ignores null override", () => {
  assert.deepEqual(M.deepMerge({ a: { b: 1 } }, { a: null }), { a: { b: 1 } });
});

test("deepMerge ignores non-object override (corrupt config)", () => {
  assert.deepEqual(M.deepMerge({ a: 1 }, "garbage"), { a: 1 });
  assert.deepEqual(M.deepMerge({ a: { b: 1 } }, { a: 5 }), { a: { b: 1 } });
});

test("deepMerge does not mutate inputs", () => {
  const base = { a: { b: 1 } };
  M.deepMerge(base, { a: { b: 2 } });
  assert.deepEqual(base, { a: { b: 1 } });
});

test("getPath returns value or fallback", () => {
  const o = { a: { b: { c: 0 } } };
  assert.equal(M.getPath(o, "a.b.c", 5), 0);
  assert.equal(M.getPath(o, "a.x.c", 5), 5);
  assert.equal(M.getPath(null, "a", 7), 7);
});

test("setPath returns copy with value set and creates parents", () => {
  const o = { a: { b: 1 } };
  const r = M.setPath(o, "a.c.d", 2);
  assert.deepEqual(r, { a: { b: 1, c: { d: 2 } } });
  assert.deepEqual(o, { a: { b: 1 } });
});

test("deepMerge and getPath ignore __proto__ and inherited keys", () => {
  const evil = JSON.parse('{"__proto__": {"polluted": 1}, "a": 2}');
  const r = M.deepMerge({ a: 1 }, evil);
  assert.equal(r.a, 2);
  assert.equal(r.polluted, undefined);
  assert.equal(M.getPath({}, "toString", "fb"), "fb");
  assert.equal(M.getPath(r, "polluted", "fb"), "fb");
});
