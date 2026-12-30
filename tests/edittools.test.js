const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/edittools.js");
const D = require("../lib/editdiff.js");

test("line tools: sort, numbers, unique, trim, tabs", () => {
    assert.deepEqual(E.LINES.sortUp(["ớt", "đá", "an", "bơ"]), ["an", "bơ", "đá", "ớt"]);
    assert.deepEqual(E.LINES.sortNumber(["x10", "x9", "-2", "không"]), ["-2", "x9", "x10", "không"]);
    assert.deepEqual(E.LINES.unique(["a", "b", "a", ""]), ["a", "b", ""]);
    assert.deepEqual(E.LINES.dropEmpty(["a", " \t", "b"]), ["a", "b"]);
    assert.deepEqual(E.LINES.trimEnd(["a \t", " b"]), ["a", " b"]);
    assert.deepEqual(E.LINES.join(["a", "  b"]), ["a b"]);
    assert.deepEqual([E.LINES.toSpaces(["\ta\tb"]), E.LINES.toTabs(["     a  b"])], [["    a   b"], ["\t a  b"]]);
});

test("letter case with Vietnamese letters", () => {
    assert.equal(E.CASES.title("đường VỀ nhà"), "Đường Về Nhà");
    assert.equal(E.CASES.sentence("XIN CHÀO. đây LÀ"), "Xin chào. Đây là");
    assert.equal(E.CASES.invert("aB Đ"), "Ab đ");
});

test("comments go on and off without changing the rest", () => {
    const lines = ["  a", "", "    b"];
    const on = E.commentLines(lines, "//");
    assert.deepEqual(on, ["  // a", "", "  //   b"]);
    assert.deepEqual(E.commentLines(on, "//"), lines);
    assert.equal(E.commentBlock(E.commentBlock("x y", ["/*", "*/"]), ["/*", "*/"]), "x y");
});

test("a column of numbers or of the same text", () => {
    assert.deepEqual(E.sequence("08", 3), ["08", "09", "10"]);
    assert.deepEqual(E.sequence("10:-5", 4), ["10", "5", "0", "-5"]);
    assert.deepEqual(E.sequence("ab", 2), ["ab", "ab"]);
});

test("JSON is laid out without touching a value: big numbers, repeated names, escapes", () => {
    const s = '{"n":12345678901234567890,"n":1.0,"a":[],"b":[1,{"c":"x, \\"y\\": {"}]}';
    const p = E.jsonPretty(s);
    assert.equal(p, '{\n  "n": 12345678901234567890,\n  "n": 1.0,\n  "a": [],\n  "b": [\n    1,\n    {\n      "c": "x, \\"y\\": {"\n    }\n  ]\n}');
    assert.equal(E.jsonSmall(p), s);
    assert.deepEqual([E.jsonPretty("{a}"), E.jsonError("{}")], [null, ""]);
});

test("XML is laid out, text with tags inside is left alone, broken XML refused", () => {
    assert.equal(E.xmlPretty('<?xml version="1.0"?><a x="1>2"><b/><c>chữ <i>x</i></c><d></d></a>'), '<?xml version="1.0"?>\n<a x="1>2">\n  <b/>\n  <c>chữ <i>x</i></c>\n  <d></d>\n</a>');
    assert.equal(E.xmlPretty("<a><b></a>"), null);
});

test("codes go there and back; what is not such a code is refused", () => {
    for (const s of ["", "a", "ab", "abc", "Tiếng Việt 😀"]) {
        if (s) assert.equal(E.toBase64(s), Buffer.from(s).toString("base64"));
        for (const [to, back] of [["base64", "unbase64"], ["url", "unurl"], ["hex", "unhex"], ["html", "unhtml"]]) if (s) assert.equal(E.CODES[back](E.CODES[to](s)), s, to);
    }
    assert.deepEqual([E.fromBase64("a*b"), E.fromBase64("/w=="), E.CODES.unurl("%zz"), E.CODES.unhex("abc")], [null, null, null, null]);
    assert.deepEqual(E.count("một hai\n😀"), { letters: 9, words: 3, lines: 2 });
});

function rebuilt(a, b, list) {
    const out = [];
    let i = 0;
    for (const h of list) { out.push(...a.slice(i, h.a), ...b.slice(h.b, h.b + h.bn)); i = h.a + h.an; }
    return out.concat(a.slice(i));
}
test("compare: the differences turn one file into the other, and are the fewest for small ones", () => {
    assert.deepEqual(D.hunks(["a", "b", "c"], ["a", "x", "c", "d"]), [{ a: 1, an: 1, b: 1, bn: 1 }, { a: 3, an: 0, b: 3, bn: 1 }]);
    assert.deepEqual(D.hunks(["a"], ["a"]), []);
    let seed = 7;
    const rnd = n => (seed = seed * 48271 % 2147483647) % n;
    for (let t = 0; t < 400; t++) {
        const a = Array.from({ length: rnd(12) }, () => "abc"[rnd(3)]), b = Array.from({ length: rnd(12) }, () => "abc"[rnd(3)]);
        const list = D.hunks(a, b);
        assert.deepEqual(rebuilt(a, b, list), b, a.join("") + " " + b.join(""));
        const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
        for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
        assert.equal(list.reduce((n, h) => n + h.an + h.bn, 0), a.length + b.length - 2 * best[0][0], a.join("") + " " + b.join(""));
    }
});

test("compare: which line stands beside which, and the next difference", () => {
    const list = D.hunks(["a", "b", "c", "d"], ["a", "c", "x", "y", "d"]);
    assert.deepEqual([0, 1, 2, 3].map(l => D.kindAt(list, "a", l)), ["", "only", "", ""]);
    assert.deepEqual([D.twin(list, "a", 2), D.twin(list, "a", 3), D.twin(list, "b", 4)], [1, 4, 3]);
    assert.equal(D.near(list, "a", 0, 1).a, 1);
});

test("two files with nothing in common end quickly as one difference", () => {
    const a = Array.from({ length: 20000 }, (_, i) => "a" + i), b = Array.from({ length: 20000 }, (_, i) => "b" + i);
    const t = Date.now();
    assert.deepEqual(rebuilt(a, b, D.hunks(a, b)), b);
    assert.ok(Date.now() - t < 8000);
});

test("XML that asks for its spaces to be kept is left as it is", () => {
    assert.equal(E.xmlPretty('<r><a xml:space="preserve">   <b/> </a><c/></r>'), '<r>\n  <a xml:space="preserve">   <b/> </a>\n  <c/>\n</r>');
});

test("the rest of the line tools", () => {
    const L = E.LINES;
    assert.deepEqual([L.sortCodeUp(["b", "B", "a"]), L.sortCodeDown(["b", "B", "a"]), L.sortLooseUp(["b", "B", "a"]), L.sortNumberDown(["1", "x", "10"]), L.sortLengthDown(["a", "ccc", "bb"])],
        [["B", "a", "b"], ["b", "a", "B"], ["a", "b", "B"], ["10", "1", "x"], ["ccc", "bb", "a"]]);
    assert.deepEqual([L.uniqueNext(["a", "a", "b", "a"]), L.dropBare(["", " ", "a"]), L.trimJoin([" a ", "", "\tb"])], [["a", "b", "a"], [" ", "a"], ["a b"]]);
    assert.deepEqual(L.shuffle(["a", "b", "c"], 4).sort(), ["a", "b", "c"]);
    assert.deepEqual([L.toSpaces(["\ta"], 2), L.toTabs(["    a"], 2), L.toTabsAll(["a   b  c", "        x y"], 4)], [["  a"], ["\t\ta"], ["a\tb  c", "\t\tx y"]]);
    assert.deepEqual(E.wrapped(["one two three", "longwordhere x"], 8), ["one two", "three", "longwordhere", "x"]);
});

test("cases that keep the capitals already there; hiding text; comments one way only", () => {
    assert.deepEqual([E.CASES.titleKeep("mở USB nhanh"), E.CASES.sentenceKeep("mở USB. xong")], ["Mở USB Nhanh", "Mở USB. Xong"]);
    assert.deepEqual([E.redacted("ab\ncđ"), E.redacted("a", true)], ["██\n██", "●"]);
    assert.deepEqual([E.commentLines(["// a"], "//", true), E.commentLines(["// a", "b"], "//", false)], [["// // a"], ["a", "b"]]);
    assert.deepEqual([E.commentBlock("a", ["/*", "*/"], false), E.commentBlock("/* a */", ["/*", "*/"], true)], ["a", "/* /* a */ */"]);
});
