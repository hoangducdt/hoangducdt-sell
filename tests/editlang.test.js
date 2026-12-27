const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib/editlang.js");
const show = (id, line, s) => L.tokens(id, line, s || 0).list.map(t => [line.slice(t.s, t.e), t.k]);

test("the language is found by name, ending or first line", () => {
    const by = ["a.JS", "/x/PKGBUILD", "b.qml", "Makefile", "c.unknown", ".env", "noext"].map(n => L.byName(n, ""));
    assert.deepEqual(by, ["js", "sh", "qml", "make", "text", "ini", "text"]);
    assert.deepEqual([L.byName("run", "#!/usr/bin/env python3"), L.byName("run", "#!/bin/sh")], ["py", "sh"]);
    const seen = {};
    for (const k in L.LANGS) for (const e of L.LANGS[k].ext.split(" ")) { assert.ok(!seen[e], e); seen[e] = k; }
});

test("words, strings, numbers and comments are told apart", () => {
    assert.deepEqual(show("js", 'const a = f("x\\"y // z", 0x1F); // hết'), [["const", "keyword"], ["f", "name"], ['"x\\"y // z"', "string"], ["0x1F", "number"], ["// hết", "comment"]]);
    assert.deepEqual(show("js", 'x = a / b / c; y(/[/`]\\//g)'), [["y", "name"], ["/[/`]\\//g", "string"]]);
    assert.deepEqual(show("sh", 'echo "$a" x#y # c'), [["echo", "type"], ['"$a"', "string"], ["# c", "comment"]]);
    assert.deepEqual(show("sql", "SELECT 1 FROM t"), [["SELECT", "keyword"], ["1", "number"], ["FROM", "keyword"]]);
    assert.deepEqual(show("json", '{"a": "b", "c": true}'), [['"a"', "name"], ['"b"', "string"], ['"c"', "name"], ["true", "type"]]);
    assert.deepEqual(show("md", "# Đầu"), [["# Đầu", "head"]]);
    assert.deepEqual(show("diff", "+x"), [["+x", "added"]]);
    assert.deepEqual(show("html", '<a href="x">chữ</a>').map(t => t[1]), ["tag", "name", "string", "tag", "tag", "tag"]);
    assert.deepEqual(show("yaml", "a: b # c"), [["a", "name"], ["# c", "comment"]]);
});

test("what starts on one line goes on in the next, wherever reading starts", () => {
    const lines = ["a /* x", "y", "z */ const b", "`q", "w`"];
    const c = L.States("js");
    assert.deepEqual(lines.map((_, l) => L.stateAt(c, lines, l) > 0), [false, true, true, false, true]);
    lines[0] = "a";
    L.forget(c, 0);
    assert.equal(L.stateAt(c, lines, 1), 0);
    const here = ["cat <<'EOF' > x", "it's", "EOF", "a"], h = L.States("sh");
    assert.deepEqual(here.map((_, l) => L.stateAt(h, here, l)), [0, "EOF", "EOF", 0]);
    const far = new Array(20000).fill("x");
    far[19990] = "/*";
    assert.ok(L.stateAt(L.States("js"), far, 19995) > 0);
});

test("the list of functions of this project's own files", () => {
    const names = (id, f) => L.symbols(id, fs.readFileSync(path.join(__dirname, "..", f), "utf8").split("\n")).map(s => s.name);
    const js = names("js", "lib/editlang.js");
    for (const n of ["byName", "tokens", "symbols"]) assert.ok(js.includes(n), n);
    assert.ok(!js.includes("if"));
    assert.ok(names("qml", "app-edit.qml").includes("ShellRoot"));
    assert.ok(names("sh", "scripts/edit-io.sh").includes("stamp"));
    assert.ok(names("md", "README.md").length > 3);
});

test("words offered: nearest first, the same letters first, never what is already typed", () => {
    const lines = ["tongCong tong", "to", "topRow", "Total"];
    assert.deepEqual(L.words("js", lines, 1, "to", 4), ["tong", "tongCong", "topRow", "Total"]);
    assert.deepEqual(L.words("js", ["func"], 0, "func", 3), ["function"]);
    assert.equal(L.prefixAt("a.đường", 7), "đường");
});

test("drawn text is escaped and keeps its spaces", () => {
    assert.equal(L.html("a <b> &", 2, [{ s: 4, e: 7, k: "tag" }], { tag: "#fff" }), 'a\u00a0<font color="#fff">&lt;b&gt;</font>\u00a0&amp;');
    assert.equal(L.html("abc", 5, [{ s: 0, e: 6, k: "tag" }], { tag: "#1" }), '<font color="#1">a</font>bc');
});
