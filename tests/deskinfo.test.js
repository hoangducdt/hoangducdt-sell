const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/deskinfo.js");

// 6.73.2: the quote and uptime widgets
test("built-in quotes: text and author on each", () => {
    assert.ok(D.QUOTES.length >= 20);
    for (const q of D.QUOTES) assert.ok(q.text && q.by, JSON.stringify(q));
});

test("parseQuotes: one per line or between |, an author after —", () => {
    assert.deepEqual(D.parseQuotes("Be kind — Someone | Just ship it\n\n  Keep going ~ Me "),
        [{ text: "Be kind", by: "Someone" }, { text: "Just ship it", by: "" }, { text: "Keep going", by: "Me" }]);
    assert.deepEqual(D.parseQuotes("  |  \n"), []);
    assert.deepEqual(D.parseQuotes(null), []);
    // a dash inside the words is not an author
    assert.deepEqual(D.parseQuotes("well-made things"), [{ text: "well-made things", by: "" }]);
});

test("pickQuote: same all day (or hour), the next one after, empty list → null", () => {
    const l = [{ text: "a" }, { text: "b" }, { text: "c" }];
    const d1 = new Date(2026, 11, 16, 0, 5), d2 = new Date(2026, 11, 16, 23, 55), d3 = new Date(2026, 11, 17, 0, 1);
    assert.equal(D.pickQuote(l, d1, "day"), D.pickQuote(l, d2, "day"));
    assert.notEqual(D.pickQuote(l, d2, "day"), D.pickQuote(l, d3, "day"));
    const h1 = new Date(2026, 11, 16, 9, 0), h2 = new Date(2026, 11, 16, 9, 59), h3 = new Date(2026, 11, 16, 10, 0);
    assert.equal(D.pickQuote(l, h1, "hour"), D.pickQuote(l, h2, "hour"));
    assert.notEqual(D.pickQuote(l, h2, "hour"), D.pickQuote(l, h3, "hour"));
    assert.equal(D.pickQuote([], d1, "day"), null);
    // every quote comes up over n days
    const seen = new Set();
    for (let i = 0; i < 3; i++) seen.add(D.pickQuote(l, new Date(2026, 0, 1 + i, 12), "day").text);
    assert.equal(seen.size, 3);
});

test("parseUptime / uptimeText", () => {
    assert.equal(D.parseUptime("12345.67 2345.60\n"), 12345.67);
    assert.equal(D.parseUptime(""), -1);
    assert.equal(D.parseUptime("x y"), -1);
    const tr = s => s;
    assert.equal(D.uptimeText(59, tr), "< 1 phút");
    assert.equal(D.uptimeText(12 * 60 + 30, tr), "12 phút");
    assert.equal(D.uptimeText(4 * 3600 + 12 * 60, tr), "4 giờ 12 phút");
    assert.equal(D.uptimeText(3 * 86400 + 4 * 3600 + 12 * 60, tr), "3 ngày 4 giờ");   // minutes dropped past a day
    assert.equal(D.uptimeText(2 * 86400, tr), "2 ngày");
    assert.equal(D.uptimeText(-1, tr), "");
});

test("quote and uptime widget types", () => {
    const W = require("../lib/widgets.js");
    assert.equal(W.TYPES.quote.category, "time");
    assert.equal(W.TYPES.uptime.category, "system");
    assert.ok(W.TYPES.quote.schema.some(s => s.key === "custom" && s.kind === "text"));
});
