"use strict";
// lib/listsync.js: a list shown by a Repeater kept in place (rows updated, not rebuilt) — a progress bar
// rebuilt on every update never animated and the card flickered (6.159.11, the user saw it)
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/listsync.js");

function apply(keys, ops) {
    const a = keys.slice();
    for (const o of ops) {
        if (o.op === "remove") a.splice(o.at, 1);
        else if (o.op === "insert") a.splice(o.at, 0, o.key);
        else if (o.op === "move") a.splice(o.to, 0, a.splice(o.from, 1)[0]);
    }
    return a;
}

test("plan: the ops turn the old keys into the new ones; rows that stay are moved, never removed and made again", () => {
    const cases = [
        [[], ["a", "b"]], [["a", "b"], []], [["a", "b", "c"], ["a", "b", "c"]], [["a", "b", "c"], ["c", "a"]],
        [["q", "x", "y"], ["q", "y", "z", "x"]], [["a"], ["b"]], [["a", "b", "c", "d"], ["d", "c", "b", "a"]],
    ];
    for (const [from, to] of cases) {
        const ops = L.plan(from, to);
        assert.deepEqual(apply(from, ops), to, JSON.stringify([from, to, ops]));
        const kept = from.filter(k => to.includes(k));
        // only rows that go are removed, only new ones inserted: the others keep their delegate
        assert.equal(ops.filter(o => o.op === "remove").length, from.length - kept.length);
        assert.equal(ops.filter(o => o.op === "insert").length, to.length - kept.length);
    }
    assert.deepEqual(L.plan(["a", "b"], ["a", "b"]), [], "nothing changed: nothing done");
});

test("keyOf: a row's key — its file (or label) and kind", () => {
    assert.equal(L.keyOf({ label: "a.txt", upload: true }), "a.txt\u0000true");
    assert.equal(L.keyOf({ label: "Dung lượng" }), "Dung lượng\u0000false");
});
