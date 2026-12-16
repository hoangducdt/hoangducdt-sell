const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../lib/undo.js");

// 6.76: global undo for deletions
test("push / pop: newest last, capped, pop of empty → null", () => {
    let s = [];
    for (let i = 0; i < 15; i++) s = U.push(s, { label: "x" + i });
    assert.equal(s.length, U.MAX);
    assert.equal(s[s.length - 1].label, "x14");
    assert.equal(s[0].label, "x" + (15 - U.MAX));
    const r = U.pop(s);
    assert.equal(r.entry.label, "x14");
    assert.equal(r.stack.length, U.MAX - 1);
    assert.deepEqual(U.pop([]), { entry: null, stack: [] });
});

test("cutLine / putLine: a removed line goes back where it was", () => {
    const t = "a\nb\nc";
    const r = U.cutLine(t, 1);
    assert.deepEqual(r, { text: "a\nc", line: "b" });
    assert.equal(U.putLine(r.text, 1, r.line), t);
    assert.equal(U.putLine("a", 9, "z"), "a\nz");          // past the end: appended
    assert.equal(U.putLine("", 0, "z"), "z");
    assert.equal(U.cutLine(t, 7), null);
});

test("putBack: a removed item back at its index (or the end), unless already there", () => {
    const l = [{ id: "a" }, { id: "c" }];
    assert.deepEqual(U.putBack(l, { id: "b" }, 1, x => x.id).map(x => x.id), ["a", "b", "c"]);
    assert.deepEqual(U.putBack(l, { id: "b" }, 9, x => x.id).map(x => x.id), ["a", "c", "b"]);
    assert.strictEqual(U.putBack(l, { id: "a" }, 0, x => x.id), l);
});
