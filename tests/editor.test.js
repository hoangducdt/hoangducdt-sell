const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/editor.js");

test("the first line of edit-io.sh open is read, the text after it is left as it is", () => {
    assert.deepEqual(E.parseOpen("UTF-8\t1\t12:3:4.5\t0\na\tb\n\n"), { enc: "UTF-8", bom: true, stamp: "12:3:4.5", writable: false, text: "a\tb\n\n" });
    for (const bad of ["", "x", "UTF-8\t1\n", "EBCDIC\t0\tx\t1\n"]) assert.equal(E.parseOpen(bad), null);
    assert.deepEqual([0, 3, 8, 1].map(E.trouble), ["", "changed", "letters", "failed"]);
});

test("a session comes back whole; damage loses only what is damaged", () => {
    const k = { h: { l: 2, c: 1 }, a: { l: 2, c: 0 }, x: 5 };
    const doc = { id: "t1", file: "/a/b.txt", number: 0, enc: "WINDOWS-1258", bom: false, stamp: "1:2:3", lang: "js", pinned: true, tint: 3, locked: true, title: "x", marks: [1], views: [{ carets: [k, k], top: 1.5 }, { carets: [], top: 0 }] };
    const draft = { ...doc, id: "t2", file: "", number: 3 };
    const s = E.readSession(E.writeSession([doc, draft], 1, true));
    assert.deepEqual([s.current, s.split, s.tabs.length], [1, true, 2]);
    assert.deepEqual(s.tabs[0], { ...doc, views: [{ carets: [{ ...k, x: -1 }], top: 1.5 }, { carets: [], top: 0 }] });
    for (const bad of ["", "{", "[]", '{"version":9,"tabs":[]}']) assert.deepEqual(E.readSession(bad).tabs, []);
    const some = E.readSession(JSON.stringify({ version: 1, current: 9, tabs: [null, { id: "../x" }, { id: "t1", views: 3, marks: "x" }, { id: "t1" }, 7] }));
    assert.deepEqual([some.tabs.map(t => t.id), some.current], [["t1"], 0]);
    assert.equal(some.tabs[0].views.length, 2);
});

test("names that are free", () => {
    assert.equal(E.freshId(["t1", "t2"], 1), "t3");
    assert.equal(E.freshNumber([1, 3]), 2);
    assert.deepEqual([E.encName("UTF-8", true), E.eolName("\r\n"), E.sizeName(1500), E.dirOf("/a"), E.nameOf("/x/y z")], ["UTF-8 BOM", "CRLF", "1.5 kB", "/", "y z"]);
});

test("at the start a kept copy always gets a tab, whatever the session says", () => {
    const tab = (id, file, number) => ({ id, file, number, enc: "UTF-8", bom: false, stamp: "none", marks: [], views: [] });
    const session = E.writeSession([tab("t1", "/a", 0), tab("t2", "", 1), tab("t3", "", 2)], 2, false);
    const s = E.readStart("t9 t3 junk/ \n" + session);
    assert.deepEqual(s.tabs.map(t => [t.id, t.file, t.number]), [["t1", "/a", 0], ["t3", "", 2], ["t9", "", 1]]);
    assert.deepEqual([s.current, s.drafts], [1, ["t3", "t9"]]);
    assert.deepEqual(E.readStart("t5 \n{broken").tabs.map(t => t.id), ["t5"]);
    assert.deepEqual(E.readStart("").tabs, []);
});

test("options and a macro are kept; wrong ones fall back", () => {
    const s = E.readSession(E.writeSession([], 0, false, { options: { wrap: true, zoom: 99, junk: 1 }, macro: [["move:left"], 5] }));
    assert.deepEqual(s.options, { ...E.OPTIONS, wrap: true, zoom: 24 });
    assert.deepEqual(s.macro, [["move:left"]]);
    assert.deepEqual(E.readSession("").options, E.OPTIONS);
});

test("rows of a hex view", () => {
    const h = E.hexRows("18\n 41 42 0a 00                                      >AB..<\n", 1);
    assert.deepEqual(h, { size: 18, rows: [{ at: "00000010", hex: "41 42 0a 00", text: "AB.." }] });
    assert.equal(E.hexRows("", 0), null);
});

test("both panes come back with their own document", () => {
    const doc = (id, file) => ({ id, file, number: 0, enc: "UTF-8", bom: false, stamp: "none", lang: "", marks: [], views: [] });
    const text = E.writeSession([doc("t1", "/a"), doc("t2", "/b")], 0, true, { right: 1, pane: 1 });
    const s = E.readStart("\n" + text);
    assert.deepEqual([s.current, s.right, s.pane, s.split], [0, 1, 1, true]);
    const gone = E.readStart("\n" + E.writeSession([doc("t1", ""), doc("t2", "/b")], 1, true, { right: 0, pane: 1 }));
    assert.deepEqual([gone.current, gone.right, gone.pane], [0, -1, 0]);
});

test("closed files and saved macros are kept; a new option falls back when it is wrong", () => {
    const s = E.readSession(E.writeSession([], 0, false, { closed: ["/a", "b", 3], macros: [{ name: "x", steps: [["newline"]] }, { name: "", steps: [] }], options: { tab: 5, newEnc: "nope", newEol: "x", keys: { save: "ctrl+k", bad: 4 }, spaces: true } }));
    assert.deepEqual([s.closed, s.macros], [["/a"], [{ name: "x", steps: [["newline"]] }]]);
    assert.deepEqual([s.options.tab, s.options.newEnc, s.options.newEol, s.options.keys, s.options.spaces], [4, "UTF-8", "\n", { save: "ctrl+k" }, true]);
});

test("paths written in a text, commands with a path, ranges of characters", () => {
    assert.deepEqual([E.pathIn(" \"../b c.txt\",", "/x/y", "/h"), E.pathIn("~/a", "/x", "/h"), E.pathIn("file:///a//b", "/x", "/h"), E.pathIn("a\nb", "/x", "/h")], ["/x/b c.txt", "/h/a", "/a/b", ""]);
    assert.deepEqual([E.pathBefore("open ~/do/fi", 12), E.pathBefore("see src/li", 10), E.pathBefore("word", 4)], ["~/do/fi", "src/li", ""]);
    assert.deepEqual([E.codeRange("128-65535"), E.codeRange("65"), E.codeRange("9-1"), E.codeRange("x")], ["[\\u0080-\\uffff]", "[\\u0041-\\u0041]", "", ""]);
    assert.deepEqual(E.entries("f\tb\0d\tz\0f\ta\0d\t.git\0").map(e => e.name), ["z", "a", "b"]);
});

test("stampEvent: after Keep mine, a second change outside is seen again", () => {
    assert.equal(E.stampEvent("1:5:9", "1:5:9", true, false), "same");
    assert.equal(E.stampEvent("1:6:10", "1:5:9", true, false), "outside");
    assert.equal(E.stampEvent("1:6:10", "1:5:9", false, false), "reload");
    assert.equal(E.stampEvent("none", "1:5:9", false, false), "lost");
    assert.equal(E.stampEvent("1:6:10", "1:5:9", true, true), "same");
    const kept = E.stampEvent("1:6:10", "1:5:9", true, false) === "outside" ? "1:6:10" : "";
    assert.equal(E.stampEvent("1:7:11", kept, true, false), "outside");
});

test("Keep mine keeps the outside stamp it was shown, never 'any'", () => {
    const d = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/edit/EditDoc.qml"), "utf8");
    const keep = /function keepMine\(\)[^\n]*/.exec(d)[0];
    assert.ok(!/"any"/.test(keep), keep);
    assert.ok(!/stamp === "any"/.test(d), "look() no longer stops on 'any'");
    assert.ok(/E\.stampEvent\(/.test(d), "the stamp check goes through stampEvent");
});

test("every path that raises the outside warning fetches the newest stamp, so Keep mine then Save can write", () => {
    const fs = require("node:fs"), path = require("node:path");
    const d = fs.readFileSync(path.join(__dirname, "../modules/apps/edit/EditDoc.qml"), "utf8");
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/edit/EditorWindow.qml"), "utf8");
    assert.match(d, /function warn\(\): void \{ outside = true; look\(\); \}/);
    assert.ok(!/outside = true;? *(\}|return)/.test(d.replace(/function warn\(\)[^\n]*/, "").replace(/doc\.seen = now;\s*doc\.outside = true;/, "")), "a bare outside = true is left");
    assert.ok(!/d\.outside = true/.test(w), "EditorWindow raises the warning through warn()");
    const look = /function look\(\): void \{\n\s*if \(([^)]*)\) return;/.exec(d)[1];
    assert.ok(!/outside/.test(look), "look() keeps reading the stamp while the warning is up: " + look);
});

test("a command of the user gets the file name as data: nothing in the name runs, whatever quotes the command uses", () => {
    const { spawnSync } = require("node:child_process");
    const run = (text, v) => { const a = E.commandArgv(text, Object.assign({ file: "", dir: "/", name: "", word: "", line: 1 }, v), "true"); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }).stdout; };
    const bad = "/tmp/a  b'\"$(echo HACK)`echo HACK`.txt";
    for (const t of ["printf %s {file}", 'printf %s "{file}"', "printf %s '{file}'", 'printf %s "$(printf %s {file})"', "printf %s \"$(printf %s '{file}')\""]) assert.equal(run(t, { file: bad }), bad, t);
    assert.equal(run("printf '%s|' {name}:{line} {x} \\{file}", { name: "a b", line: 3 }), "a b:3|{x}|{file}|");
    assert.equal(run('printf "%s|" "{dir}/{word}"', { dir: "/", word: "* $HOME" }), "//* $HOME|");
});
