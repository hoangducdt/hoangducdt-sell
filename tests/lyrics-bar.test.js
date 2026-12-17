"use strict";
// Lyrics on the bar (6.125): the bar's music module shows the current synced line instead of the title
// while it plays; before the first line, on an empty (instrumental) line, or without synced lyrics, the title.
const test = require("node:test");
const assert = require("node:assert");
const L = require("../lib/lyrics.js");

const lines = [{ t: 5, text: "Dòng một" }, { t: 9, text: "" }, { t: 12, text: "  Dòng hai  " }];

test("barLine: the current line, else the title", () => {
    assert.equal(L.barLine(lines, 0, "Bài hát"), "Dòng một");
    assert.equal(L.barLine(lines, 2, "Bài hát"), "Dòng hai");
    assert.equal(L.barLine(lines, 1, "Bài hát"), "Bài hát", "an instrumental gap");
    assert.equal(L.barLine(lines, -1, "Bài hát"), "Bài hát", "before the first line");
    assert.equal(L.barLine([], -1, "Bài hát"), "Bài hát");
    assert.equal(L.barLine(lines, 7, "Bài hát"), "Bài hát", "an index past the end");
    assert.equal(L.barLine(null, 0, "Bài hát"), "Bài hát");
});

test("barLine: a long line keeps its words (the bar elides it), whitespace collapsed", () => {
    assert.equal(L.barLine([{ t: 0, text: "a\t b   c" }], 0, "x"), "a b c");
});
