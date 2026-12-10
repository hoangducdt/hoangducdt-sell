const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/pacman.js");

test("facing: horizontal bar faces the way he last moved, moving or not", () => {
  assert.deepEqual(P.facing(false, false, false), { rotation: 0, flip: false });
  assert.deepEqual(P.facing(false, true, true), { rotation: 0, flip: true });
  assert.deepEqual(P.facing(false, true, false), { rotation: 0, flip: true });
});

test("facing: vertical bar turns up/down only while moving (chomping), upright at rest", () => {
  assert.deepEqual(P.facing(true, false, true), { rotation: 90, flip: false });
  assert.deepEqual(P.facing(true, true, true), { rotation: -90, flip: false });
  assert.deepEqual(P.facing(true, false, false), { rotation: 0, flip: false });
  assert.deepEqual(P.facing(true, true, false), { rotation: 0, flip: false });
});
