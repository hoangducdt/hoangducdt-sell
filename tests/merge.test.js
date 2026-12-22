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

test("readText: empty file after a good load is a write in progress, not an empty config", () => {
  assert.equal(M.readText("", true), null);
  assert.equal(M.readText("  \n", true), null);
  assert.deepEqual(M.readText("", false), {});
  assert.deepEqual(M.readText('{"a":1}', true), { a: 1 });
  assert.throws(() => M.readText("[1]", true), /root is not an object/);
  assert.throws(() => M.readText('{"a":', true));
});

test("Config.qml: an empty read keeps memory, holds writes until the file has content", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "../config/Config.qml"), "utf8");
  assert.doesNotMatch(src, /JSON\.parse\(text\(\) \|\| "\{\}"\)/);
  assert.match(src, /Merge\.readText\(text\(\), root\.loadedOk\)/);
  assert.match(src, /if \(midWrite\) \{ heldWrite = true; return; \}/);
  assert.match(src, /Merge\.readBack\(parsed, root\.user, writeTimer\.running \|\| held \? root\.onDisk : null\)/);
  assert.match(src, /onDisk = user;\s*file\.setText/);
});

test("readBack while a write waits: keys changed outside join the shell's own changes (audit 12 R1#1)", () => {
    const disk = { bar: { position: "top", size: 30 }, dock: { on: true }, gone: 1 };
    const mine = { bar: { position: "left", size: 30 }, dock: { on: true }, gone: 1 };
    const outside = { bar: { position: "top", size: 40 }, dock: { on: true }, mirror: { cursor: false } };
    assert.deepEqual(M.readBack(outside, mine, disk), { bar: { position: "left", size: 40 }, dock: { on: true }, mirror: { cursor: false } });
    assert.deepEqual(M.readBack({ a: 2, l: [1, 2] }, { a: 3, l: [1] }, { a: 1, l: [1] }), { a: 3, l: [1, 2] }, "changed on both sides: the shell's");
    assert.deepEqual(M.readBack({ a: 1, b: 2 }, { b: 2 }, { a: 1, b: 2 }), null, "taken out here stays out");
    assert.equal(M.readBack(disk, mine, disk), null, "nothing changed outside");
    assert.deepEqual(M.readBack({ a: { b: 1, c: 2 } }, { a: { b: 1 } }, { a: { b: 1 } }), { a: { b: 1, c: 2 } });
});

test("setPath(obj, 'a.b', null) removes the key and the empty parent", () => {
    assert.deepEqual(M.setPath({ a: { b: 1 }, c: 2 }, "a.b", null), { c: 2 });
    assert.deepEqual(M.setPath({ a: { b: 1, d: 3 } }, "a.b", null), { a: { d: 3 } });
    assert.deepEqual(M.setPath({ a: { x: { b: 1 } }, k: 0 }, "a.x.b", null), { k: 0 });
    assert.deepEqual(M.setPath({ c: 2 }, "a.b", null), { c: 2 }, "nothing to take out: nothing made");
    assert.deepEqual(M.setPath({ t: 0.5 }, "t", null), {});
    assert.deepEqual(M.setPath({ a: [1, null] }, "a", [1, null]), { a: [1, null] }, "null inside a value stays");
    const src = { a: { b: 1 } };
    M.setPath(src, "a.b", null);
    assert.deepEqual(src, { a: { b: 1 } }, "the given object is not changed");
    assert.equal(JSON.stringify(M.setPath({ a: { b: 1 } }, "a.b", null)).includes("null"), false);
});
