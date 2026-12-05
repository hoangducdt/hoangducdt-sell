const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/collapse.js");

// rail: page 0 has no group; groups start at 1 (personal), 4 (system), 7 (advanced)
const starts = { 1: "personal", 4: "system", 7: "advanced" };

test("collapse: each page's group (pages before the first header have none)", () => {
    assert.deepEqual([0, 1, 3, 4, 6, 7, 9].map(i => C.groupOf(starts, i)), ["", "personal", "personal", "system", "system", "advanced", "advanced"]);
});

test("collapse: a page shows unless its group is collapsed — the open page always shows", () => {
    assert.equal(C.pageShown(starts, ["system"], 5, 0), false);
    assert.equal(C.pageShown(starts, ["system"], 5, 5), true);
    assert.equal(C.pageShown(starts, ["system"], 2, 0), true);
    assert.equal(C.pageShown(starts, ["system"], 0, 3), true);
    assert.equal(C.pageShown(starts, [], 5, 0), true);
});

test("collapse: toggling a key keeps the list free of duplicates and junk", () => {
    assert.deepEqual(C.toggle([], "a"), ["a"]);
    assert.deepEqual(C.toggle(["a", "b"], "a"), ["b"]);
    assert.deepEqual(C.toggle(["a", "a", 3, null], "b"), ["a", "b"]);
    assert.deepEqual(C.toggle(undefined, ""), []);
    assert.equal(C.has(["Thời tiết"], "Thời tiết"), true);
    assert.equal(C.has(null, "x"), false);
});

test("collapse: defaults — nothing collapsed", () => {
    assert.deepEqual(require("../lib/defaults.js").DEFAULTS.settings, { collapsedGroups: [], collapsedSections: [] });
});
