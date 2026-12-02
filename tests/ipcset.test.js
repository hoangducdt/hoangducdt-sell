const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../lib/ipcset.js");

test("JSON with spaces (one argument) is taken whole", () => {
    assert.deepEqual(I.parseValue('[1, "a b", {"c": 2}]', [0]), { ok: true, value: [1, "a b", { c: 2 }] });
    assert.deepEqual(I.parseValue('"left"', "top"), { ok: true, value: "left" });
    assert.deepEqual(I.parseValue("null", 4), { ok: true, value: null });
    assert.deepEqual(I.parseValue("12", null), { ok: true, value: 12 });       // unset → anything
});

test("a cut-off or unparsable value is an error that says how to pass it", () => {
    const r = I.parseValue("[1,", []);
    assert.equal(r.ok, false);
    assert.match(r.error, /invalid JSON/);
    assert.match(r.error, /one quoted argument/);
});

test("a list can't become an object (or the other way), nor a scalar a list", () => {
    const a = I.parseValue('{"0": {"id": "clock"}}', [{ id: "clock" }]);
    assert.equal(a.ok, false);
    assert.match(a.error, /expects a list/);
    assert.equal(I.parseValue("[1]", { a: 1 }).ok, false);
    assert.match(I.parseValue("[1]", { a: 1 }).error, /expects an object/);
    assert.equal(I.parseValue("[1]", "top").ok, false);
    assert.equal(I.parseValue('{"a":1}', 3).ok, false);
});
