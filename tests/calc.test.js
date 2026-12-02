const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/calc.js");

test("plain arithmetic is detected", () => {
  assert.equal(C.expression("2+3*4"), "2+3*4");
  assert.equal(C.expression("(1.5 + 2) / 3"), "(1.5 + 2) / 3");
  assert.equal(C.expression("2^10"), "2^10");
});

test("= prefix allows anything (units, functions)", () => {
  assert.equal(C.expression("=10 km to mi"), "10 km to mi");
  assert.equal(C.expression("= sqrt(2)"), "sqrt(2)");
  assert.equal(C.expression("="), null);
});

test("unfinished or non-math input is rejected", () => {
  assert.equal(C.expression("2+"), null);
  assert.equal(C.expression("=2*"), null);
  assert.equal(C.expression("42"), null);
  assert.equal(C.expression("hello"), null);
  assert.equal(C.expression("firefox 2"), null);
  assert.equal(C.expression("(2+3"), null);
});

test("result cleaning", () => {
  assert.equal(C.result("2+3", "5\n"), "5");
  assert.equal(C.result("2+3", ""), null);
  assert.equal(C.result("2+3", "error: x"), null);
  assert.equal(C.result("5", "5"), null);
});

test("qalc echo of an unevaluable expression (re-spaced) is rejected", () => {
  assert.equal(C.result("10/0", "10 / 0"), null);
  assert.equal(C.result("0/0", "0 / 0\n"), null);
});

test("unicode minus in results becomes ASCII", () => {
  assert.equal(C.result("-5+3", "−2"), "-2");
});
