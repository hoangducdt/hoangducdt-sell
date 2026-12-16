const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/dict.js");
const plain = require("../lib/traytip.js").plain;

test("validWord: letters of any script, spaces, - and ', at most 60; the rest refused", () => {
    assert.equal(D.validWord(" xin chào "), "xin chào");
    assert.equal(D.validWord("rock'n'roll"), "rock'n'roll");
    assert.equal(D.validWord("中文"), "中文");
    for (const w of ["", "   ", "a/b", "a?b", "a#b", "x".repeat(61), "a\nb", "-rf"]) assert.equal(D.validWord(w), null, w);
});

test("argv: curl to the Wiktionary REST definition of the word, https only", () => {
    const a = D.argv("xin chào");
    assert.equal(a[0], "curl");
    assert.equal(a[a.length - 1], "https://en.wiktionary.org/api/rest_v1/page/definition/xin%20ch%C3%A0o");
    assert.ok(a.indexOf("=https") > 0);
    assert.equal(D.argv("a/b"), null);
    assert.equal(D.pageUrl("xin chào"), "https://en.wiktionary.org/wiki/xin_ch%C3%A0o");
});

const SAMPLE = JSON.stringify({
    en: [{ partOfSpeech: "Noun", language: "English", definitions: [
        { definition: "<span></span>A <a href=\"/wiki/x\">happy</a> &amp; lucky discovery", examples: ["<i>Pure</i> serendipity."] },
        { definition: "  " },
        { definition: "two" }, { definition: "three" }, { definition: "four" }] }],
    vi: [{ partOfSpeech: "Verb", language: "Vietnamese", definitions: [{ definition: "to greet", parsedExamples: [{ example: "xin chào" }] }] }],
    fr: [{ partOfSpeech: "Noun", language: "French", definitions: [{ definition: "un" }] }],
    other: [{ partOfSpeech: "Noun", language: "Zzz", definitions: [{ definition: "z" }] }]
});

test("parse: the UI language first, then English, then the rest; tags out, at most 3 meanings a group", () => {
    const r = D.parse(SAMPLE, "vi", plain);
    assert.deepEqual(r.map(g => g.language), ["Vietnamese", "English", "French", "Zzz"]);
    assert.deepEqual(r[0], { language: "Vietnamese", pos: "Verb", defs: [{ text: "to greet", example: "xin chào" }] });
    assert.deepEqual(r[1].defs, [{ text: "A happy & lucky discovery", example: "Pure serendipity." }, { text: "two", example: "" }, { text: "three", example: "" }]);
    assert.deepEqual(D.parse(SAMPLE, "en", plain).map(g => g.language).slice(0, 2), ["English", "Vietnamese"]);
});

test("parse: junk and empty answers give no groups", () => {
    for (const t of ["", "nope", "null", "[]", '{"title":"Not found."}', '{"en":"x"}', '{"en":[{"definitions":[{"definition":""}]}]}'])
        assert.deepEqual(D.parse(t, "vi", plain), [], t);
});
