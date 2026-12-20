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

// An editor (or `cat >`, `jq … > file`) that rewrites config.json in place truncates it first: the
// watcher can read it empty. That empty read once replaced the whole config with {} and the next
// write (desktop widgets seeding their defaults) saved it — the user's config was gone (2026-12-09)
test("readText: empty file after a good load is a write in progress, not an empty config", () => {
  assert.equal(M.readText("", true), null);
  assert.equal(M.readText("  \n", true), null);            // however long it stays empty (a 3 s gap lost it too)
  assert.deepEqual(M.readText("", false), {});              // first read: an empty file is an empty config
  assert.deepEqual(M.readText('{"a":1}', true), { a: 1 });
  assert.throws(() => M.readText("[1]", true), /root is not an object/);
  assert.throws(() => M.readText('{"a":', true));
});

test("Config.qml: an empty read keeps memory, holds writes until the file has content", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "../config/Config.qml"), "utf8");
  assert.doesNotMatch(src, /JSON\.parse\(text\(\) \|\| "\{\}"\)/);
  assert.match(src, /Merge\.readText\(text\(\), root\.loadedOk\)/);
  assert.match(src, /if \(midWrite\) \{ heldWrite = true; return; \}/);
  // a change held meanwhile is newer than the file read next: it wins, then is written
  assert.match(src, /Merge\.readBack\(parsed, root\.user, writeTimer\.running \|\| held\)/);
});

// audit 11 R4#8: `config set <key> null` ("reset") left "<key>": null and the emptied block in config.json —
// null takes the key out (its default applies again) and the objects it leaves empty go with it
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
