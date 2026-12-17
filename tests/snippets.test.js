// 6.65: snippets — saved texts the launcher (prefix &) or `qs ipc call snippets copy <key>` copies to the
// clipboard, with {date} {time} {datetime} {date:pattern} {clipboard} filled in (lib/snippets.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/snippets.js");

test("clean: entries with a key and a text, key trimmed / one word, first of a key wins, at most 100", () => {
    assert.deepEqual(S.clean([
        { key: " addr ", label: " Nhà ", text: "12 Lê Lợi" },
        { key: "addr", text: "twice" },                 // the same key again: dropped
        { key: "", text: "x" }, { key: "k" }, null, "x", { key: "k2", text: "" },
        { key: "a b", text: "t" }                       // a key is one word: spaces → -
    ]), [{ key: "addr", label: "Nhà", text: "12 Lê Lợi" }, { key: "a-b", label: "", text: "t" }]);
    assert.deepEqual(S.clean("nope"), []);
    assert.equal(S.clean(Array.from({ length: 120 }, (_, i) => ({ key: "k" + i, text: "t" }))).length, S.MAX);
    assert.equal(S.clean([{ key: "x".repeat(80), text: "t" }])[0].key.length, S.KEY_MAX);
    assert.equal(S.clean([{ key: "k", text: "y".repeat(S.TEXT_MAX + 10) }])[0].text.length, S.TEXT_MAX);
});

test("expand: date / time / datetime / a date pattern / clipboard; {{ }} are braces; others stay", () => {
    const now = new Date(2026, 11, 16, 9, 5, 7);     // Wed 16 Dec 2026 09:05:07
    const ctx = { now, lang: "vi", clipboard: "CLIP" };
    assert.equal(S.expand("Ngày {date} lúc {time}", ctx), "Ngày 16/12/2026 lúc 09:05");
    assert.equal(S.expand("{datetime}", ctx), "16/12/2026 09:05");
    assert.equal(S.expand("{date:EEE, dd MMMM yyyy}", ctx), "Thứ 4, 16 Tháng 12 2026");
    assert.equal(S.expand("{date:yyyy-MM-dd HH:mm:ss}", ctx), "2026-12-16 09:05:07");
    assert.equal(S.expand("> {clipboard} <", ctx), "> CLIP <");
    assert.equal(S.expand("{{date}} {unknown} {", ctx), "{date} {unknown} {");
    assert.equal(S.expand("{clipboard}", { now }), "", "no clipboard text: empty");
    assert.equal(S.expand(null, ctx), "");
});

test("expand does not run anything: $(…) and backticks stay text", () => {
    assert.equal(S.expand("$(rm -rf ~) `id` {time}", { now: new Date(2026, 0, 1, 1, 2) }), "$(rm -rf ~) `id` 01:02");
});

test("needsClipboard: only a text using {clipboard} waits for the clipboard to be read", () => {
    assert.ok(S.needsClipboard("a {clipboard} b"));
    assert.ok(!S.needsClipboard("a {{clipboard}} b"));
    assert.ok(!S.needsClipboard("{date}"));
});

test("find: by key, case ignored", () => {
    const l = [{ key: "Addr", label: "", text: "x" }];
    assert.equal(S.find(l, "addr").text, "x");
    assert.equal(S.find(l, "nope"), null);
    assert.equal(S.find("bad", "addr"), null);
});

test("newKey: snip, then snip-2, snip-3… (case ignored)", () => {
    assert.equal(S.newKey([]), "snip");
    assert.equal(S.newKey([{ key: "Snip" }, { key: "snip-2" }]), "snip-3");
    assert.equal(S.newKey(null), "snip");
});

test("preview: one line, at most n characters", () => {
    assert.equal(S.preview("a\n  b\tc", 40), "a ⏎ b c");
    assert.equal(S.preview("x".repeat(50), 10), "x".repeat(9) + "…");
});

test("snippets are private: never carried by a preset (lib/presets.js PRIVATE)", () => {
    const P = require("../lib/presets.js");
    assert.ok(P.PRIVATE.some(p => p.length === 1 && p[0] === "snippets"));
});
