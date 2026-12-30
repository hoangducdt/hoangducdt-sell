const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/edittabs.js");
const tabs = [{ k: "a", pinned: true }, { k: "b", changed: true }, { k: "c" }, { k: "d" }];
const keys = l => l.map(t => t.k).join("");

test("closing several tabs leaves pinned ones, except when closing all", () => {
    assert.deepEqual(["All", "Others", "Left", "Right", "Unchanged", "Unpinned", "x"].map(h => keys(E.toClose(tabs, 2, h))), ["abcd", "bd", "b", "d", "cd", "bcd", ""]);
});
test("pinned tabs stay in front whatever is moved or sorted", () => {
    assert.equal(keys(E.moved(tabs, 3, 0)), "adbc");
    assert.equal(keys(E.moved(tabs, 0, 9)), "abcd");
    const info = t => ({ name: { a: "z.txt", b: "b.js", c: "a.md", d: "c" }[t.k], size: { a: 1, b: 30, c: 4, d: 200 }[t.k] });
    assert.deepEqual(["name", "-name", "type", "size", "-size"].map(h => keys(E.sorted(tabs, h, info))), ["acbd", "adbc", "adbc", "acbd", "adbc"]);
});
test("closed files are remembered once, the last one first; names that cannot be a file", () => {
    assert.deepEqual(E.remember(["/a", "/b", "/c"], "/b", 2), ["/b", "/a"]);
    assert.deepEqual(["", "..", "a/b", "a\nb", "x".repeat(256), "ổn.txt"].map(E.badName), [true, true, true, true, true, false]);
});

test("closing: a tab whose draft is still being read waits, then asks; it is never dropped with its draft", () => {
    assert.equal(E.closing({ changed: false, kept: false, ready: true }), "drop");
    assert.equal(E.closing({ changed: true, kept: true, ready: true }), "ask");
    assert.equal(E.closing({ changed: false, kept: true, ready: false }), "wait");
    assert.equal(E.closing({ changed: false, kept: true, ready: true }), "drop");
    assert.equal(E.closing({ changed: false, kept: false, ready: false }), "drop");
});

test("EditorWindow closes tabs through closing(), and a waiting tab is asked about once its draft is in", () => {
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/edit/EditorWindow.qml"), "utf8");
    assert.ok(/B\.closing\(d\)/.test(w), "close() decides with B.closing");
    assert.ok(!/if \(!d\.changed\) \{ drop\(d\)/.test(w), "the old check that dropped a tab while its draft was loading is gone");
});

test("later: a close asked for while another tab is being asked about waits its turn, once", () => {
    assert.deepEqual(E.later([], "b"), ["b"]);
    assert.deepEqual(E.later(["a"], "b"), ["a", "b"]);
    assert.deepEqual(E.later(["b"], "b"), ["b"]);
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/edit/EditorWindow.qml"), "utf8");
    assert.match(w, /if \(toClose && toClose !== d\) \{ queue = B\.later\(queue, d\.key\); return; \}/);
});

test("a save that cannot start lets go of the close it was asked for, so later tabs do not wait forever", () => {
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/edit/EditorWindow.qml"), "utf8");
    assert.match(w, /function begin\(d: var, path: string, force: bool\): void \{ if \(!d\.save\(path, force\) && !d\.saving\) letGo\(d, "busy"\); \}/);
    assert.match(w, /if \(B\.dropsOnRefusal\(d, why\)\) drop\(d\);/);
    assert.ok(!/[^.]d\.save\((""|p), (force|false)\)/.test(w.replace(/function begin[^\n]*/, "")), "every save goes through begin()");
    assert.match(w, /busy: I18n\.tr\("Tệp đang được đọc lại, thử lưu sau"\)/);
});

test("dropsOnRefusal: a tab that still holds an unsaved copy is never dropped when something is refused", () => {
    for (const why of ["busy", "draft", "failed", "denied", "changed"]) {
        assert.equal(E.dropsOnRefusal({ ready: false, kept: true, file: "/f" }, why), false, why);
        assert.equal(E.dropsOnRefusal({ ready: false, kept: true, file: "" }, why), false, why);
        assert.equal(E.dropsOnRefusal({ ready: true, kept: false, file: "/f" }, why), false, why);
    }
    assert.equal(E.dropsOnRefusal({ ready: false, kept: false, file: "/f" }, "denied"), true);
    assert.equal(E.dropsOnRefusal({ ready: false, kept: false, file: "/f" }, "draft"), false);
    assert.equal(E.dropsOnRefusal({ ready: false, kept: false, file: "" }, "draft"), true);
});
