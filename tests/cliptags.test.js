"use strict";
// Clipboard tags (6.123.2): kept by a hash of cliphist's preview of the text (never the text itself), so a
// pin and the history entry with the same text share them; "#tag" in the search narrows the list.
const test = require("node:test");
const assert = require("node:assert");
const T = require("../lib/cliptags.js");

test("preview is cliphist's: whitespace collapsed, cut to 100 characters + …", () => {
    assert.equal(T.preview("  a\tb\n\n  c "), "a b c");
    const long = "  a\tb\n\n  c " + "x".repeat(120) + " é";
    assert.equal(T.preview(long), "a b c " + "x".repeat(94) + "…");
    assert.equal(T.preview("😀".repeat(101)), "😀".repeat(100) + "…", "counted in characters, not UTF-16 units");
    assert.equal(T.preview("x".repeat(100)), "x".repeat(100));
});

test("key: the same for the same preview, different otherwise, never the text", () => {
    assert.equal(T.key("hello"), T.key("hello"));
    assert.notEqual(T.key("hello"), T.key("hellp"));
    assert.match(T.key("mật khẩu bí mật"), /^[0-9a-f]{8}$/);
    assert.equal(T.keyOfText("  hello \n world"), T.key("hello world"));
});

test("parseTags: commas or spaces, # dropped, lower case, no doubles, bounded", () => {
    assert.deepEqual(T.parseTags("#Việc, địa-chỉ  việc ,,"), ["việc", "địa-chỉ"]);
    assert.deepEqual(T.parseTags(""), []);
    assert.deepEqual(T.parseTags("# ##"), []);
    assert.equal(T.parseTags("a".repeat(40))[0].length, T.TAG_MAX);
    assert.equal(T.parseTags("a b c d e f g h i j k").length, T.TAGS_MAX);
    assert.equal(T.format(["a", "b"]), "#a #b");
    assert.equal(T.format([]), "");
});

test("query takes the #tags out of the search text", () => {
    assert.deepEqual(T.query("#việc  hà nội #X"), { tags: ["việc", "x"], text: "hà nội" });
    assert.deepEqual(T.query("abc"), { tags: [], text: "abc" });
    assert.deepEqual(T.query("# abc"), { tags: [], text: "# abc" }, "a lone # is text");
});

test("matches: every wanted tag starts one of the entry's tags", () => {
    assert.equal(T.matches(["việc", "nhà"], []), true);
    assert.equal(T.matches(["việc", "nhà"], ["vi"]), true);
    assert.equal(T.matches(["việc", "nhà"], ["vi", "nh"]), true);
    assert.equal(T.matches(["việc"], ["nhà"]), false);
    assert.equal(T.matches(undefined, ["a"]), false);
});

test("the map: parse junk safely, set / clear, move to another key, drop keys no longer listed", () => {
    assert.deepEqual(T.parse("{"), {});
    assert.deepEqual(T.parse("[1]"), {});
    assert.deepEqual(T.parse('{"abc12345":["A","a"],"x":"no","y":[]}'), { abc12345: ["a"] });
    let m = T.set({}, "k1", ["a"]);
    m = T.set(m, "k2", ["b"]);
    assert.deepEqual(m, { k1: ["a"], k2: ["b"] });
    assert.deepEqual(T.set(m, "k1", []), { k2: ["b"] });
    assert.deepEqual(T.move(m, "k1", "k3"), { k2: ["b"], k3: ["a"] });
    assert.deepEqual(T.move(m, "kx", "k3"), m);
    assert.deepEqual(T.clean(m, ["k2", "k9"]), { k2: ["b"] });
    assert.equal(T.serialize({ k: ["a"] }), '{"k":["a"]}\n');
});
