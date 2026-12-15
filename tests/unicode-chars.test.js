// 6.34: find a Unicode symbol (arrow, math, Greek, other symbols) by name in the emoji picker — the data
// from UnicodeData.txt (scripts/gen-unicode.js → assets/data/unicode.json), searched with the emoji.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const E = require("../lib/emoji.js");
const G = require("../scripts/gen-unicode.js");

test("gen-unicode parse: only the groups' ranges, names lower-case, controls / unnamed left out", () => {
    const txt = ["0041;LATIN CAPITAL LETTER A;Lu;0;L;;;;;N;;;;0061;", "2192;RIGHTWARDS ARROW;Sm;0;ON;;;;;N;RIGHT ARROW;;;;",
                 "2211;N-ARY SUMMATION;Sm;0;ON;;;;;Y;;;;;", "03B1;GREEK SMALL LETTER ALPHA;Ll;0;L;;;;;N;;;0391;;0391",
                 "20AC;EURO SIGN;Sc;0;ET;;;;;N;;;;;", "2065;<reserved>;Cn;;;;;;;;;;;;", "009F;<control>;Cc;0;BN;;;;;N;APPLICATION PROGRAM COMMAND;;;;"].join("\n");
    const g = id => E.GROUPS.findIndex(x => x.id === id);
    assert.deepEqual(G.parse(txt), [["→", "rightwards arrow", g("arrows")], ["∑", "n-ary summation", g("math")], ["α", "greek small letter alpha", g("greek")], ["€", "euro sign", g("chars")]]);
});

test("unicode.json: the committed data — each group well filled, searchable with the emoji", () => {
    const file = path.join(__dirname, "../assets/data/unicode.json");
    const raw = fs.readFileSync(file);   // (read once: size and content from the same read)
    assert.ok(raw.length < 160000);
    const list = JSON.parse(raw.toString("utf8"));
    for (const id of ["arrows", "math", "greek", "chars"]) assert.ok(E.pick(list, "", id, []).length >= 48, id);
    assert.ok(E.pick(list, "rightwards arrow", "", []).some(e => e[0] === "→"));
    assert.ok(E.pick(list, "infinity", "", []).some(e => e[0] === "∞"));
    assert.ok(E.pick(list, "alpha", "", []).some(e => e[0] === "α"));
    assert.ok(E.pick(list, "degree", "", []).some(e => e[0] === "°"));
    assert.equal(new Set(list.map(e => e[0])).size, list.length);
});
