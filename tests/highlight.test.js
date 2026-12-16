// 6.51.1: a small syntax highlighter for the clipboard's code preview — HTML spans for a Text
// (RichText): comments, strings, numbers, keywords; everything else escaped.
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/highlight.js");

const C = { comment: "#111111", string: "#222222", number: "#333333", keyword: "#444444" };
const span = (c, t) => '<span style="color:' + c + '">' + t + "</span>";

test("js: keyword, string, number, comment; HTML escaped", () => {
    assert.equal(H.html('const a = "x<y"; // n', "js", C),
        span(C.keyword, "const") + " a = " + span(C.string, "&quot;x&lt;y&quot;") + "; " + span(C.comment, "// n"));
    assert.equal(H.html("return 42 && b", "js", C), span(C.keyword, "return") + " " + span(C.number, "42") + " &amp;&amp; b");
});

test("python / shell: # comments; a word that only contains a keyword is no keyword", () => {
    assert.equal(H.html("def f(): # x", "python", C), span(C.keyword, "def") + " f(): " + span(C.comment, "# x"));
    assert.equal(H.html("echo $HOME # c", "shell", C), span(C.keyword, "echo") + " $HOME " + span(C.comment, "# c"));
    assert.equal(H.html("define", "python", C), "define");
});

test("newlines → <br>, spaces kept (&nbsp; for indentation), a string never spans a newline", () => {
    assert.equal(H.html("a\n  b", "js", C), "a<br>&nbsp;&nbsp;b");
    assert.equal(H.html('"a\nb"', "js", C), "&quot;a<br>b&quot;");
});

test("limit: at most n lines (the rest dropped, with a … line)", () => {
    assert.equal(H.html("a\nb\nc", "text", C, 2), "a<br>b<br>…");
});
