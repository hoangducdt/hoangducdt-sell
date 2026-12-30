const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const F = require("../lib/editfind.js");
const T = require("../lib/textbuf.js");
const at = r => r && [r.a.l, r.a.c, r.b.l, r.b.c];

test("find: normal text is taken literally, letter case, whole words with Vietnamese letters", () => {
    const lines = ["a.b axb", "Đường đường", "tiếng tiếngs"];
    assert.deepEqual(F.all(F.compile("a.b"), lines).map(at), [[0, 0, 0, 3]]);
    assert.equal(F.all(F.compile("đường"), lines).length, 2);
    assert.equal(F.all(F.compile("đường", { caseful: true }), lines).length, 1);
    assert.deepEqual(F.all(F.compile("tiếng", { whole: true }), lines).map(at), [[2, 0, 2, 5]]);
    assert.deepEqual([F.compile("").empty, F.compile("(", { mode: "regex" }).ok], [true, false]);
});

test("find next goes round both ways", () => {
    const lines = ["x a", "a", "b"], q = F.compile("a");
    assert.deepEqual(at(F.next(q, lines, { l: 0, c: 3 })), [1, 0, 1, 1]);
    assert.deepEqual(at(F.next(q, lines, { l: 1, c: 1 })), [0, 2, 0, 3]);
    assert.deepEqual(at(F.next(q, lines, { l: 0, c: 2 }, true)), [1, 0, 1, 1]);
    assert.equal(F.next(F.compile("zz"), lines, { l: 0, c: 0 }), null);
});

test("matches across lines, extended and by pattern; replacing them is one undo step", () => {
    const b = T.create("a\nb\na\nb\n");
    const q = F.compile("a\\nb", { mode: "extended" });
    assert.deepEqual(F.all(q, b.lines).map(at), [[0, 0, 1, 1], [2, 0, 3, 1]]);
    T.change(b, [T.caret(0, 0)], F.edits(q, b.lines, "c\\td"), null, "");
    assert.equal(T.text(b), "c\td\nc\td\n");
    T.undo(b);
    T.change(b, [T.caret(0, 0)], F.edits(F.compile("(\\w)\\n(\\w)", { mode: "regex" }), b.lines, "$2$1$$$&\\n"), null, "");
    assert.equal(T.text(b), "ba$a\nb\n\nba$a\nb\n\n");
    const e = T.create("a\nb");
    T.change(e, [T.caret(0, 0)], F.edits(F.compile("^", { mode: "regex" }), e.lines, "> "), null, "");
    assert.equal(T.text(e), "> a\n> b");
});

test("replace only inside a selection; what was matched is not read as an escape", () => {
    const lines = ["a a", "a a"];
    assert.equal(F.edits(F.compile("a"), lines, "b", { a: { l: 0, c: 1 }, b: { l: 1, c: 1 } }).length, 2);
    const q = F.compile("(.+)", { mode: "regex" });
    assert.equal(F.edits(q, ["C:\\new"], "[$1]")[0].text, "[C:\\new]");
});

test("find in files: names with colons, the folder's own names, only the files asked for", t => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-grep-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    fs.writeFileSync(path.join(d, "a:1:b.txt"), "không\nĐây có\n");
    fs.writeFileSync(path.join(d, "c.md"), "đây có -- dấu\n");
    const go = (text, o) => F.grepRows(spawnSync("grep", F.grepArgs(text, d, o), { env: { ...process.env, LC_ALL: "C.UTF-8" } }).stdout.toString(), d);
    assert.deepEqual(go("đây có", {}).map(r => [r.name, r.line]).sort(), [["a:1:b.txt", 1], ["c.md", 0]]);
    assert.deepEqual(go("đây", { files: "*.md", caseful: true }).map(r => r.name), ["c.md"]);
    assert.deepEqual(go("-- d", {}).map(r => r.text), ["đây có -- dấu"]);
    assert.equal(go("c[ó]$", { mode: "regex" }).length, 1);
});

test("a pattern never splits a surrogate pair, and a replacement brings no carriage return into the lines", () => {
    const q = F.compile("^.", { mode: "regex" });
    assert.deepEqual(F.edits(q, ["\u{1f600}a"], "X", null).map(e => [e.from.c, e.to.c]), [[0, 2]]);
    assert.ok(F.compile("a\\-b", { mode: "regex" }).ok);
    assert.equal(F.edits(F.compile("b", { mode: "extended" }), ["b"], "x\\r\\ny", null)[0].text, "x\ny");
});

test("find in files: only the names, once each; in the open tabs: one row per line", t => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-grep-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    fs.writeFileSync(path.join(d, "xuống\ndòng.txt"), "a\na\n");
    fs.writeFileSync(path.join(d, "b.md"), "aa\n");
    fs.writeFileSync(path.join(d, "c.md"), "z\n");
    const go = o => spawnSync("grep", F.grepFiles("a", d, o), { env: { ...process.env, LC_ALL: "C.UTF-8" } }).stdout.toString().split("\0").filter(x => x).map(x => path.basename(x)).sort();
    assert.deepEqual(go({}), ["b.md", "xuống\ndòng.txt"]);
    assert.deepEqual(go({ whole: true }), ["xuống\ndòng.txt"]);
    assert.deepEqual(F.lineRows(F.compile("a"), ["a a", "", "  ba "], 10), [{ line: 0, text: "a a" }, { line: 2, text: "ba" }]);
    assert.equal(F.lineRows(F.compile("a"), ["a", "a", "a"], 2).length, 2);
});
