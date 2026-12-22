const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/emacs.js");

function run(text, cur, key, ring) {
    const r = E.edit(text, cur, key, ring);
    if (!r) return null;
    let t = text;
    if (r.remove) t = t.slice(0, r.remove[0]) + t.slice(r.remove[1]);
    if (r.insert) t = t.slice(0, r.insert[0]) + r.insert[1] + t.slice(r.insert[0]);
    return { text: t, cursor: r.cursor, killed: r.killed };
}

test("Ctrl+A / Ctrl+E: start / end of the current line", () => {
    assert.deepEqual(run("hello world", 5, "a"), { text: "hello world", cursor: 0, killed: undefined });
    assert.equal(run("hello world", 5, "e").cursor, 11);
    assert.equal(run("one\ntwo three\nfour", 8, "a").cursor, 4);
    assert.equal(run("one\ntwo three\nfour", 8, "e").cursor, 13);
});

test("Ctrl+U / Ctrl+K: kill to the start / end of the line, the text to the kill ring", () => {
    assert.deepEqual(run("hello world", 6, "u"), { text: "world", cursor: 0, killed: "hello " });
    assert.deepEqual(run("hello world", 5, "k"), { text: "hello", cursor: 5, killed: " world" });
    assert.deepEqual(run("ab\ncd", 2, "k"), { text: "abcd", cursor: 2, killed: "\n" });
    assert.deepEqual(run("ab\ncd", 4, "u"), { text: "ab\nd", cursor: 3, killed: "c" });
    assert.equal(run("abc", 3, "k"), null);
    assert.equal(run("abc", 0, "u"), null);
});

test("Ctrl+W: the word before the cursor, with the spaces after it (unix-word-rubout)", () => {
    assert.deepEqual(run("git commit -m", 13, "w"), { text: "git commit ", cursor: 11, killed: "-m" });
    assert.deepEqual(run("git commit   ", 13, "w"), { text: "git ", cursor: 4, killed: "commit   " });
    assert.deepEqual(run("a/b/c", 5, "w"), { text: "", cursor: 0, killed: "a/b/c" });
    assert.equal(run("", 0, "w"), null);
});

test("Ctrl+Y: yanks the last kill; nothing killed → no edit", () => {
    assert.deepEqual(run("ac", 1, "y", "b"), { text: "abc", cursor: 2, killed: undefined });
    assert.equal(run("ac", 1, "y", ""), null);
});

test("keyOf: only Ctrl + one of a e u k w y, no other modifier; skipped keys left to the field's owner", () => {
    const CTRL = 0x04000000, SHIFT = 0x02000000;
    assert.equal(E.keyOf(0x41, CTRL), "a");
    assert.equal(E.keyOf(0x57, CTRL), "w");
    assert.equal(E.keyOf(0x41, CTRL | SHIFT), "");
    assert.equal(E.keyOf(0x41, 0), "");
    assert.equal(E.keyOf(0x42, CTRL), "");
    assert.equal(E.keyOf(0x4b, CTRL, ["k"]), "");
    assert.equal(E.keyOf(0x4b, CTRL | 0x20000000), "k");
});

test("edit: a cursor out of range is clamped; unknown key → null", () => {
    assert.equal(run("abc", 99, "a").cursor, 0);
    assert.equal(E.edit("abc", 1, "z"), null);
});

test("Ctrl+A at the start of the line selects all; elsewhere it moves to the start", () => {
    assert.deepEqual(E.edit("ab\ncd", 4, "a", ""), { cursor: 3 });
    assert.deepEqual(E.edit("ab\ncd", 3, "a", ""), { selectAll: true });
    assert.deepEqual(E.edit("abc", 0, "a", ""), { selectAll: true });
    assert.deepEqual(E.edit("", 0, "a", ""), { selectAll: true });
});

test("every QML file that calls EmacsKeys imports the services it lives in (6.167)", () => {
    const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, "..");
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".qml") ? [path.join(d, e.name)] : []);
    const bad = [...walk(path.join(root, "modules")), ...walk(path.join(root, "components"))].filter(f => { const s = fs.readFileSync(f, "utf8"); return /\bEmacsKeys\./.test(s) && !/^import qs\.services/m.test(s); });
    assert.deepEqual(bad.map(f => path.relative(root, f)), []);
});
