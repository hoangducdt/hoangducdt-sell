const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/fileops.js");

test("request lines: copy / move with sources and target, rename, mkdir, answer, cancel", () => {
    assert.deepEqual(JSON.parse(O.copyLine(3, "copy", ["/a/x", "/a/y"], "/b")), { id: 3, op: "copy", src: ["/a/x", "/a/y"], dir: "/b" });
    assert.deepEqual(JSON.parse(O.copyLine(4, "move", ["/a/x"], "/b")), { id: 4, op: "move", src: ["/a/x"], dir: "/b" });
    assert.equal(O.copyLine(5, "delete", ["/a"], "/b"), "");
    assert.equal(O.copyLine(5, "copy", [], "/b"), "");
    assert.deepEqual(JSON.parse(O.renameLine(6, "/a/x", "y z")), { id: 6, op: "rename", path: "/a/x", name: "y z" });
    assert.deepEqual(JSON.parse(O.mkdirLine(7, "/a", "Mới")), { id: 7, op: "mkdir", dir: "/a", name: "Mới" });
    assert.deepEqual(JSON.parse(O.answerLine(8, "both", true)), { id: 8, op: "answer", do: "both", all: true });
    assert.equal(O.answerLine(8, "explode", false), "");
    assert.deepEqual(JSON.parse(O.cancelLine(9)), { id: 9, op: "cancel" });
});

test("nameProblem: empty, slash, dot names, too long in bytes, taken by another item; the item's own name is fine", () => {
    assert.equal(O.nameProblem("ok.txt", ["a"]), "");
    assert.equal(O.nameProblem("   ", []), "empty");
    assert.equal(O.nameProblem("a/b", []), "slash");
    assert.equal(O.nameProblem("a\u0000b", []), "slash");
    assert.equal(O.nameProblem(".", []), "dot");
    assert.equal(O.nameProblem("..", []), "dot");
    assert.equal(O.nameProblem("ệ".repeat(86), []), "long");
    assert.equal(O.nameProblem("ệ".repeat(85), []), "");
    assert.equal(O.nameProblem("A", ["a", "A"]), "exists");
    assert.equal(O.nameProblem("A", ["a", "A"], "A"), "");
});

test("freshName: the base when free, else base (2), (3)… past what is taken", () => {
    assert.equal(O.freshName("Thư mục mới", []), "Thư mục mới");
    assert.equal(O.freshName("Thư mục mới", ["Thư mục mới"]), "Thư mục mới (2)");
    assert.equal(O.freshName("New", ["New", "New (2)", "New (3)"]), "New (4)");
});

test("clipboard: cut pastes as a move and is used up, copy pastes as a copy and stays; empty paths mean nothing to paste", () => {
    const cut = O.clip("cut", ["/a/x"]);
    assert.equal(O.pasteOp(cut), "move");
    assert.deepEqual(O.afterPaste(cut), O.clip("", []));
    const copy = O.clip("copy", ["/a/x", "/a/x", "rel", "/a/y"]);
    assert.deepEqual(copy.paths, ["/a/x", "/a/y"]);
    assert.equal(O.pasteOp(copy), "copy");
    assert.deepEqual(O.afterPaste(copy), copy);
    assert.equal(O.pasteOp(O.clip("copy", [])), "");
    assert.equal(O.pasteOp(O.clip("steal", ["/a"])), "");
    assert.equal(O.isCut(cut, "/a/x"), true);
    assert.equal(O.isCut(copy, "/a/x"), false);
});

test("undoFor: copy and mkdir go to the trash, move goes back folder by folder, rename takes the old name back, trash restores", () => {
    assert.deepEqual(O.undoFor({ op: "copy", made: [{ from: "/a/x", to: "/b/x" }, { from: "/a/y", to: "/b/y (2)" }] }), { kind: "trash", paths: ["/b/x", "/b/y (2)"] });
    assert.deepEqual(O.undoFor({ op: "mkdir", made: [{ from: "", to: "/b/New" }] }), { kind: "trash", paths: ["/b/New"] });
    assert.deepEqual(O.undoFor({ op: "move", made: [{ from: "/a/x", to: "/b/x" }, { from: "/c/y", to: "/b/y" }, { from: "/a/z", to: "/b/z" }] }),
        { kind: "move", groups: [{ dir: "/a", src: ["/b/x", "/b/z"] }, { dir: "/c", src: ["/b/y"] }] });
    assert.deepEqual(O.undoFor({ op: "rename", made: [{ from: "/a/x%20y", to: "/a/z" }] }), { kind: "rename", path: "/a/z", name: "x y" });
    assert.deepEqual(O.undoFor({ op: "trash", paths: ["/a/x"] }), { kind: "restore", paths: ["/a/x"] });
    assert.equal(O.undoFor({ op: "copy", made: [] }), null);
    assert.equal(O.undoFor({ op: "rename", made: [{ from: "/a/%FF", to: "/a/z" }] }), null, "an old name that is not text cannot be typed back");
    assert.equal(O.undoFor(null), null);
});

test("trashArgv / restoreArgv: plain paths after --, sh first; restore runs the repo's script with the paths", () => {
    const t = O.trashArgv(["/a/x y", "/b"]);
    assert.equal(t[0], "sh");
    assert.deepEqual(t.slice(-2), ["/a/x y", "/b"]);
    assert.ok(t[2].indexOf("gio trash --") >= 0);
    const r = O.restoreArgv("/repo", ["/a/x y"]);
    assert.deepEqual(r.slice(0, 2), ["bash", "/repo/scripts/trash-restore.sh"]);
    assert.equal(r[r.length - 1], "/a/x y");
    assert.equal(O.trashArgv([]), null);
    assert.equal(O.restoreArgv("/repo", []), null);
});

test("errorKey: each helper code has a message key, unknown codes the general one", () => {
    for (const c of ["exists", "missing", "denied", "space", "readonly", "name", "big", "device", "notdir", "same", "inside", "special", "changed", "type", "kept"])
        assert.notEqual(O.errorKey(c), O.errorKey("other"), c);
    assert.equal(O.errorKey("zzz"), O.errorKey("other"));
});

test("progressShare: bytes when known, else files, clamped to 0..1", () => {
    assert.equal(O.progressShare({ bytes: 50, allBytes: 200, files: 1, allFiles: 4 }), 0.25);
    assert.equal(O.progressShare({ bytes: 0, allBytes: 0, files: 3, allFiles: 4 }), 0.75);
    assert.equal(O.progressShare({ bytes: 500, allBytes: 200 }), 1);
    assert.equal(O.progressShare({}), 0);
});

test("restoreArgv: takes the newest trashed copy of each path back from the home trash, never over an existing file, fails when nothing matches", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-trash "));
    try {
        const data = path.join(d, "da ta"), trash = path.join(data, "Trash");
        fs.mkdirSync(path.join(trash, "files"), { recursive: true });
        fs.mkdirSync(path.join(trash, "info"), { recursive: true });
        const orig = path.join(d, "w o", "tệp 1.txt");
        const put = (name, body, date) => {
            fs.writeFileSync(path.join(trash, "files", name), body);
            fs.writeFileSync(path.join(trash, "info", name + ".trashinfo"), "[Trash Info]\nPath=" + orig.split("/").map(encodeURIComponent).join("/") + "\nDeletionDate=" + date + "\n");
        };
        put("tệp 1.txt", "older", "2026-01-01T10:00:00");
        put("tệp 1.2.txt", "newer", "2026-03-01T10:00:00");
        const run = paths => { const a = O.restoreArgv(path.join(__dirname, ".."), paths); return spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, XDG_DATA_HOME: data } }); };
        assert.equal(run([orig]).status, 0);
        assert.equal(fs.readFileSync(orig, "utf8"), "newer");
        assert.deepEqual(fs.readdirSync(path.join(trash, "info")), ["tệp 1.txt.trashinfo"]);
        assert.notEqual(run([orig]).status, 0, "the path is taken again: nothing is written over it");
        assert.equal(fs.readFileSync(orig, "utf8"), "newer");
        assert.ok(fs.existsSync(path.join(trash, "files", "tệp 1.txt")));
        assert.notEqual(run([path.join(d, "never")]).status, 0);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("cleanName: spaces, tabs and newlines around a typed name are dropped, inside ones kept", () => {
    assert.equal(O.cleanName("  a b.txt \n"), "a b.txt");
    assert.equal(O.cleanName("\ta"), "a");
    assert.equal(O.cleanName(""), "");
    assert.equal(O.nameProblem(O.cleanName("  ")), "empty");
});
