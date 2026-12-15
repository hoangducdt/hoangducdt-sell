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

test("expression: unit conversions without '=' ('to', 'in', 'sang', '->', '→'); words alone are not one", () => {
    const C = require("../lib/calc.js");
    assert.equal(C.expression("10 km to mi"), "10 km to -mi");
    assert.equal(C.expression("10km in m"), "10km to -m");
    assert.equal(C.expression("100 °F sang °C"), "100 °F to -°C");
    assert.equal(C.expression("5.5 kg -> lb"), "5.5 kg to -lb");
    assert.equal(C.expression("2 GiB → MB"), "2 GiB to -MB");
    assert.equal(C.expression("1,5 h sang min"), "1.5 h to -min");
    assert.equal(C.expression("firefox to"), null);
    assert.equal(C.expression("go to bed"), null);
    assert.equal(C.expression("10 km"), null);
    assert.equal(C.expression("10 km to"), null);
});

test("argv: qalc always reads a decimal point (a Vietnamese/German locale would read 1.5 as 15)", () => {
    const C = require("../lib/calc.js");
    assert.deepEqual(C.argv("1.5*2"), ["qalc", "-t", "-s", "decimal comma off", "1.5*2"]);
});

test("currency (6.11): ISO codes in any case become qalc's upper-case codes; isCurrency spots them", () => {
    const C = require("../lib/calc.js");
    assert.equal(C.expression("100 usd to vnd"), "100 USD to -VND");
    assert.equal(C.expression("2,5 eur sang cny"), "2.5 EUR to -CNY");
    assert.equal(C.isCurrency("100 USD to -VND"), true);
    assert.equal(C.isCurrency("10 km to -mi"), false);
    assert.equal(C.expression("10 km to mi"), "10 km to -mi");
});

test("argv: rates refreshed (-e) only when asked — a currency query with rates older than a day", () => {
    const C = require("../lib/calc.js");
    assert.deepEqual(C.argv("1 USD to -VND", true), ["qalc", "-t", "-e", "-s", "decimal comma off", "1 USD to -VND"]);
    assert.equal(C.ratesStale(0, 1e12), true);
    assert.equal(C.ratesStale(1e12 - 3600000, 1e12), false);
    assert.equal(C.ratesStale(1e12 - 86400001, 1e12), true);
});
