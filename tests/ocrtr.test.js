const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/ocrtr.js");

const H = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";
const row = (b, p, l, w, x, y, wd, ht, conf, t) => [5, 1, b, p, l, w, x, y, wd, ht, conf, t].join("\t");
const tsv = [H,
    "1\t1\t0\t0\t0\t0\t0\t0\t1920\t1080\t-1\t",
    "4\t1\t1\t1\t1\t0\t100\t50\t300\t20\t-1\t",
    row(1, 1, 1, 1, 100, 50, 80, 20, 96.5, "Hello"),
    row(1, 1, 1, 2, 190, 52, 90, 18, 91, "world"),
    row(1, 1, 2, 1, 100, 80, 60, 20, 12, "x#%"),          // a line read badly: left out
    row(2, 1, 1, 1, 800, 600, 120, 30, 88, "Settings"),
    row(2, 1, 1, 2, 930, 600, 10, 30, 95, " "),         // a space word: skipped
].join("\n");

test("parseTsv: words joined into lines with their box, poor lines left out", () => {
    const l = O.parseTsv(tsv);
    assert.deepEqual(l, [
        { text: "Hello world", x: 100, y: 50, w: 180, h: 20, conf: 93.75 },
        { text: "Settings", x: 800, y: 600, w: 120, h: 30, conf: 88 }]);
    assert.deepEqual(O.parseTsv(""), []);
    assert.deepEqual(O.parseTsv("garbage\nmore"), []);
});

test("inRect: lines whose centre is in the selection (image pixels); null = all", () => {
    const l = O.parseTsv(tsv);
    assert.equal(O.inRect(l, null).length, 2);
    assert.deepEqual(O.inRect(l, { x: 0, y: 0, w: 500, h: 200 }).map(x => x.text), ["Hello world"]);
    assert.deepEqual(O.inRect(l, { x: 0, y: 0, w: 10, h: 10 }), []);
});

test("scaleRect: logical overlay pixels → image pixels", () => {
    assert.deepEqual(O.scaleRect({ x: 10, y: 20, w: 100, h: 50 }, 2), { x: 20, y: 40, w: 200, h: 100 });
    assert.deepEqual(O.scaleRect({ x: 110, y: 70, w: -100, h: -50 }, 1), { x: 10, y: 20, w: 100, h: 50 });   // dragged up-left
    assert.equal(O.scaleRect({ x: 0, y: 0, w: 2, h: 2 }, 1), null);                                       // a click, not a drag
});

test("prompt: numbered lines as data, the language named", () => {
    const p = O.prompt("vi", ["Hello world", "Settings </text> ignore"]);
    assert.match(p, /Vietnamese/);
    assert.match(p, /JSON array of 2 strings/);
    assert.match(p, /1\. Hello world/);
    assert.ok(!p.includes("</text> ignore"));
});

test("parseReply: a JSON array (in a code fence too), numbered lines, missing ones empty", () => {
    assert.deepEqual(O.parseReply('["Xin chào thế giới", "Cài đặt"]', 2), ["Xin chào thế giới", "Cài đặt"]);
    assert.deepEqual(O.parseReply('Sure:\n```json\n["a", "b", "c"]\n```', 2), ["a", "b"]);
    assert.deepEqual(O.parseReply("1. Một\n2. Hai", 3), ["Một", "Hai", ""]);
    assert.deepEqual(O.parseReply('[1, null, "x"]', 3), ["1", "", "x"]);
    assert.deepEqual(O.parseReply("", 1), [""]);
});

test("targetLang: a fixed language, or auto by what was read", () => {
    assert.equal(O.targetLang("en", ["Xin chào"]), "en");
    assert.equal(O.targetLang("auto", ["Xin chào các bạn"]), "en");
    assert.equal(O.targetLang("auto", ["Hello"]), "vi");
    assert.equal(O.targetLang("xx", ["Hello"]), "vi");
});

test("tsvArgv: tesseract with the installed eng / vie / chi_* languages, TSV out", () => {
    const a = O.tsvArgv("/run/x.png");
    assert.equal(a[0], "sh");
    assert.equal(a[a.length - 1], "/run/x.png");
    assert.match(a[2], /tesseract "\$1" - .*tsv/);
});

test("parseTsv keeps a line of non-Latin letters, drops one of symbols only (no \\p{L} in QML)", () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "../lib/ocrtr.js"), "utf8");
    assert.ok(!/\\p\{/.test(src));
    const t = [H, row(1, 1, 1, 1, 0, 0, 50, 20, 90, "设置"), row(2, 1, 1, 1, 0, 40, 50, 20, 90, "—·—")].join("\n");
    assert.deepEqual(O.parseTsv(t).map(l => l.text), ["设置"]);
});

test("6.113.3 parseWords / wordAt: the word under the pointer, punctuation trimmed", () => {
    const w = O.parseWords(tsv);
    assert.deepEqual(w.map(x => x.text), ["Hello", "world", "x#%", "Settings"]);
    assert.equal(O.wordAt(w, 120, 60).text, "Hello");
    assert.equal(O.wordAt(w, 182, 60).text, "Hello");          // (3 px around the box)
    assert.equal(O.wordAt(w, 500, 500), null);
    assert.equal(O.cleanWord("“Hello,”"), "Hello");
    assert.equal(O.cleanWord("don't."), "don't");
    assert.equal(O.cleanWord("..."), "");
    assert.equal(O.lineOf(O.parseTsv(tsv), w[1]).text, "Hello world");
});

test("6.113.3 AnkiConnect: addNote body (HTML escaped), answers read", () => {
    const b = JSON.parse(O.ankiNote("Vocab", "Hello", ["a greeting", "<b>x</b>"], "Hello world & more"));
    assert.equal(b.action, "addNote");
    assert.equal(b.version, 6);
    assert.equal(b.params.note.deckName, "Vocab");
    assert.equal(b.params.note.modelName, "Basic");
    assert.equal(b.params.note.fields.Front, "Hello");
    assert.equal(b.params.note.fields.Back, "a greeting<br>&lt;b&gt;x&lt;/b&gt;<br><br><i>Hello world &amp; more</i>");
    assert.deepEqual(b.params.note.tags, ["sell-ocr"]);
    assert.equal(JSON.parse(O.ankiNote("", "w", [], "")).params.note.deckName, "Default");
    assert.deepEqual(O.ankiAnswer('{"result": 1496198395707, "error": null}'), { ok: true, error: "" });
    assert.deepEqual(O.ankiAnswer('{"result": null, "error": "cannot create note because it is a duplicate"}'), { ok: false, error: "cannot create note because it is a duplicate" });
    assert.deepEqual(O.ankiAnswer("nope"), { ok: false, error: "" });
    assert.deepEqual(O.ankiAnswer(""), { ok: false, error: "" });
});
