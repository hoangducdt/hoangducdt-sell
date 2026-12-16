// 6.118.1: several notes tabs, one file each (lib/notes.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/notes.js");

test("clean: broken JSON, odd ids, duplicates, empty or long titles; a gone current → the first tab", () => {
    assert.deepEqual(N.clean(""), { tabs: [], current: "main" });
    assert.deepEqual(N.clean("{oops"), { tabs: [], current: "main" });
    const s = N.clean(JSON.stringify({ tabs: [{ id: "tabc", title: " Việc " }, { id: "../x", title: "bad" }, { id: "tabc", title: "dup" }, { id: "tq1", title: "" }, { id: "tz", title: "x".repeat(80) }], current: "tq1" }));
    assert.deepEqual(s.tabs.map(t => t.id), ["tabc", "tq1", "tz"]);
    assert.equal(s.tabs[0].title, "Việc");
    assert.equal(s.tabs[1].title, "");
    assert.equal(s.tabs[2].title.length, 40);
    assert.equal(s.current, "tq1");
    assert.equal(N.clean(JSON.stringify({ tabs: [{ id: "tabc", title: "a" }], current: "tgone" })).current, "main");
    assert.equal(N.clean(JSON.stringify({ tabs: "no" })).tabs.length, 0);
});

test("defaultTitle: the first free 'base N' from 2", () => {
    assert.equal(N.defaultTitle([], "Ghi chú"), "Ghi chú 2");
    assert.equal(N.defaultTitle([{ id: "ta", title: "Ghi chú 2" }, { id: "tb", title: "Ghi chú 3" }], "Ghi chú"), "Ghi chú 4");
    assert.equal(N.defaultTitle([{ id: "ta", title: "Ghi chú 3" }], "Ghi chú"), "Ghi chú 2");
});

test("add: a new id (not taken), the default title, the new tab selected", () => {
    const r = N.add({ tabs: [], current: "main" }, "", 1000, "Ghi chú");
    assert.match(r.id, /^t[a-z0-9]+$/);
    assert.deepEqual(r.state.tabs, [{ id: r.id, title: "Ghi chú 2" }]);
    assert.equal(r.state.current, r.id);
    const r2 = N.add(r.state, "Mua sắm", 1000, "Ghi chú");
    assert.notEqual(r2.id, r.id);
    assert.equal(r2.state.tabs[1].title, "Mua sắm");
});

test("rename: trimmed; empty keeps the old title; the first tab and unknown ids do nothing", () => {
    const s = { tabs: [{ id: "ta", title: "A" }], current: "ta" };
    assert.equal(N.rename(s, "ta", "  B ").tabs[0].title, "B");
    assert.equal(N.rename(s, "ta", "   ").tabs[0].title, "A");
    assert.deepEqual(N.rename(s, "main", "X"), s);
    assert.deepEqual(N.rename(s, "tq", "X"), s);
});

test("remove: the neighbour gets selected; the first tab cannot go", () => {
    const s = { tabs: [{ id: "ta", title: "A" }, { id: "tb", title: "B" }, { id: "tc", title: "C" }], current: "tb" };
    const r = N.remove(s, "tb");
    assert.deepEqual(r.tabs.map(t => t.id), ["ta", "tc"]);
    assert.equal(r.current, "tc");
    assert.equal(N.remove({ tabs: [{ id: "ta", title: "A" }], current: "ta" }, "ta").current, "main");
    assert.equal(N.remove({ tabs: [{ id: "ta", title: "A" }, { id: "tb", title: "B" }], current: "tb" }, "tb").current, "ta");
    assert.equal(N.remove(s, "ta").current, "tb");     // another tab removed: the selection stays
    assert.deepEqual(N.remove(s, "main"), s);
});

test("fileOf: the first tab is notes.md, others notes-<id>.md, odd ids nothing", () => {
    assert.equal(N.fileOf("/s", "main"), "/s/notes.md");
    assert.equal(N.fileOf("/s", "tab1"), "/s/notes-tab1.md");
    assert.equal(N.fileOf("/s", "../etc"), "");
    assert.equal(N.fileOf("/s", ""), "");
});
