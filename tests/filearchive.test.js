const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const A = require("../lib/filearchive.js");

const file = (n, more) => Object.assign({ n, p: "/h/" + n }, more);

test("isArchive: by the end of the name, any case; not a folder, not a broken link", () => {
    for (const n of ["a.zip", "A.ZIP", "a.tar.gz", "a.tgz", "a.7z", "a.rar", "nhật ký.log.xz", "x.iso"]) assert.ok(A.isArchive(file(n)), n);
    for (const e of [file("a.txt"), file("zip"), file("a.zip", { d: true }), file("a.zip", { b: true }), null]) assert.ok(!A.isArchive(e));
});

test("items: pack for anything, extract only when every chosen item is an archive", () => {
    assert.deepEqual(A.items([file("a.zip"), file("b.7z")]), ["extractHere", "extractTo", "pack"]);
    assert.deepEqual(A.items([file("a.zip"), file("b.txt")]), ["pack"]);
    assert.deepEqual(A.items([file("d", { d: true })]), ["pack"]);
    assert.deepEqual(A.items([file("gone", { b: true })]), []);
    assert.deepEqual(A.items([]), []);
    assert.deepEqual(A.commands([file("a.zip")]).map(c => c.key), ["extractHere"]);
    assert.deepEqual(A.commands([file("a.txt")]), []);
});

test("firstName: the item's own name without its ending, a folder's whole name, the folder's name for several", () => {
    assert.equal(A.firstName([{ name: "ảnh.1.jpg" }], "h", "x"), "ảnh.1");
    assert.equal(A.firstName([{ name: "v1.2", d: true }], "h", "x"), "v1.2");
    assert.equal(A.firstName([{ name: ".bashrc" }], "h", "x"), ".bashrc");
    assert.equal(A.firstName([{ name: "src.tar.gz" }], "h", "x"), "src");
    assert.equal(A.firstName([{ name: "a" }, { name: "b" }], "h", "x"), "h");
    assert.equal(A.firstName([{ name: "a" }, { name: "b" }], "", "x"), "x");
});

test("freeName: counts up until the whole name with its ending is free", () => {
    assert.equal(A.freeName("a", ".zip", ["a.7z"]), "a");
    assert.equal(A.freeName("a", ".zip", ["a.zip", "a (2).zip"]), "a (3)");
});

test("packLine / extractLine: a password only goes with a format that can lock", () => {
    assert.deepEqual(JSON.parse(A.packLine(1, ["/a"], "/b", "n", ".zip", "s")), { id: 1, op: "pack", src: ["/a"], dir: "/b", name: "n", ext: ".zip", secret: "s" });
    assert.deepEqual(JSON.parse(A.packLine(1, ["/a"], "/b", "n", ".7z", "s", { level: 9, encryptNames: true, splitMB: 100 })), { id: 1, op: "pack", src: ["/a"], dir: "/b", name: "n", ext: ".7z", secret: "s", level: 9, encryptNames: true, splitMB: 100 });
    assert.equal(JSON.parse(A.packLine(1, ["/a"], "/b", "n", ".tar.gz", "s")).secret, "");
    assert.equal(A.packLine(1, [], "/b", "n", ".zip", ""), "");
    assert.equal(A.packLine(1, ["/a"], "/b", "", ".zip", ""), "");
    assert.deepEqual(JSON.parse(A.extractLine(2, ["/a.zip"], "/b")), { id: 2, op: "extract", src: ["/a.zip"], dir: "/b", secret: "" });
    assert.equal(A.extractLine(2, ["/a.zip"], ""), "");
});

test("multi-volume detection and archive management line builders", () => {
    assert.ok(A.isArchive(file("game.7z.001")));
    assert.ok(A.isArchive(file("movie.part1.rar")));
    assert.deepEqual(A.items([file("a.zip")]), ["browseArchive", "extractHere", "extractTo", "pack"]);
    assert.equal(JSON.parse(A.listLine(3, "/a.7z", "pw")).op, "archiveList");
    assert.equal(JSON.parse(A.previewLine(4, "/a.7z", "sub/a.txt", "pw")).entry, "sub/a.txt");
    assert.deepEqual(JSON.parse(A.extractSelectedLine(5, "/a.zip", ["a.txt"], "/out", "")).entries, ["a.txt"]);
    assert.equal(JSON.parse(A.extractSelectedLine(5, "/a.zip", ["a.txt"], "/out", "", "rename")).conflict, "rename");
    assert.equal(JSON.parse(A.testLine(6, "/a.zip", "")).op, "archiveTest");
    assert.equal(JSON.parse(A.addLine(7, "/a.zip", ["/f.txt"], "sub", "mk", "overwrite")).into, "sub");
    assert.equal(A.openLine(8, "/a.zip", ["a.txt"], "", ""), "");
    assert.equal(JSON.parse(A.openLine(8, "/a.zip", ["a.txt"], "/c", "")).op, "archiveOpen");
    assert.equal(JSON.parse(A.deleteLine(8, "/a.zip", ["a.txt"], "")).op, "archiveDelete");
    assert.equal(JSON.parse(A.renameLine(9, "/a.zip", "a.txt", "b.txt", "")).newName, "b.txt");
});

test("wantSecret: locked archives apart from other failures", () => {
    const r = A.wantSecret([{ path: "/a.zip", name: "a.zip", code: "password" }, { path: "/b.zip", name: "b.zip", code: "broken" }]);
    assert.deepEqual(r.locked, [{ path: "/a.zip", name: "a.zip" }]);
    assert.deepEqual(r.rest.map(f => f.code), ["broken"]);
});

test("pickArgv: asks our own file app for a folder, hands back what it wrote and leaves no temporary folder", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arch-"));
    const tmp = path.join(dir, "tmp");
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.mkdirSync(tmp);
    const app = path.join(dir, "scripts", "app.sh");
    fs.writeFileSync(app, '#!/bin/sh\n[ "$1" = files ] || exit 1\nprintf "%s" "$SELL_PICK" > "' + dir + '/asked"\n[ -z "$ANSWER" ] || printf "%s" "$ANSWER" > "$SELL_PICK_OUT"\n', { mode: 0o755 });
    const argv = A.pickArgv(dir, "/h/%20x", "T'", "L");
    const run = answer => spawnSync(argv[0], argv.slice(1), { encoding: "utf8", env: Object.assign({}, process.env, { TMPDIR: tmp, ANSWER: answer }) }).stdout;
    assert.equal(A.pickedDir(run('{"uris":["file:///h/%C3%A1"]}')), "/h/%C3%A1");
    assert.equal(A.pickedDir(run("")), "");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "asked"), "utf8")), { mode: "open", directory: true, folder: "/h/%20x", title: "T'", label: "L" });
    assert.deepEqual(fs.readdirSync(tmp), []);
    fs.rmSync(dir, { recursive: true });
});

test("undoFor: what packing or extracting made goes to the trash", () => {
    const O = require("../lib/fileops.js");
    for (const op of ["pack", "extract"]) assert.deepEqual(O.undoFor({ op, made: [{ from: "/a", to: "/b" }] }), { kind: "trash", paths: ["/b"] });
    assert.equal(O.undoFor({ op: "extract", made: [] }), null);
});

test("inFolder: one folder at a time, folders without their own entry included, files after folders, sizes added up", () => {
    const list = [{ path: "b10.txt", dir: false, size: 1 }, { path: "b9.txt", dir: false, size: 1 }, { path: "p/q/1.txt", dir: false, size: 5 }, { path: "p", dir: true, size: 0 }, { path: "p/2.txt", dir: false, size: 2 }, { path: "pq.txt", dir: false, size: 1 }];
    assert.deepEqual(A.inFolder(list, "").map(e => [e.name, e.dir, e.size]), [["p", true, 7], ["b9.txt", false, 1], ["b10.txt", false, 1], ["pq.txt", false, 1]]);
    assert.deepEqual(A.inFolder(list, "p").map(e => e.path), ["p/q", "p/2.txt"]);
    assert.deepEqual(A.found(list, " 1.TXT ").map(e => e.name), ["p/q/1.txt"]);
    const many = Array.from({ length: 5000 }, (_, i) => ({ path: "f" + i, dir: false, size: 1 }));
    assert.equal(A.inFolder(many, "").length, 5000);
});

test("editable: the kinds that can be written back", () => {
    for (const n of ["/a.zip", "/a.7z", "/a.tar", "/a.tar.gz", "/a.TGZ", "/a.tar.zst"]) assert.ok(A.editable(n), n);
    for (const n of ["/a.rar", "/a.7z.001", "/a.iso", "/a.gz", "/a.tar.lz4"]) assert.ok(!A.editable(n), n);
});

test("dragging out of an archive: the picked entries travel together, nothing twice", () => {
    assert.deepEqual(A.dragged("x.txt", []), ["x.txt"]);
    assert.deepEqual(A.dragged("x.txt", ["y.txt"]), ["x.txt"]);
    assert.deepEqual(A.dragged("d", ["d", "d/a.txt", "da.txt"]), ["d", "da.txt"]);
    assert.equal(A.openLine(8, "/a.zip", [], "/c", ""), "");
});

test("archive viewer: a zip's note is sent to be written; other kinds are not asked", () => {
    assert.deepEqual(JSON.parse(A.noteLine(4, "/a/gói.zip", "ghi chú\nmới", "")), { id: 4, op: "archiveNote", path: "/a/gói.zip", note: "ghi chú\nmới", secret: "" });
    assert.equal(A.noteLine(4, "rel.zip", "x", ""), "");
    assert.ok(A.notable("/a/X.ZIP") && !A.notable("/a/b.7z") && !A.notable("/a/b.tar.gz"));
});

test("archive viewer: extracting everything asks for each top-level item once", () => {
    const entries = [{ path: "a" , dir: true }, { path: "a/b.txt" }, { path: "c.txt" }, { path: "d/e/f.txt" }];
    assert.deepEqual(A.topLevel(entries), ["a", "c.txt", "d"]);
    assert.deepEqual(A.topLevel([]), []);
});

test("archive viewer: everything shown can be picked at once", () => {
    assert.deepEqual(A.pickAll([{ path: "a" }, { path: "b/c" }], { x: true }), { x: true, a: true, "b/c": true });
});

test("archive viewer: properties count files and folders, sizes and how well it packed", () => {
    const s = A.summary([{ path: "a", dir: true }, { path: "a/b", size: 1000, packed: 250 }, { path: "c", size: 1000, packed: 0 }]);
    assert.deepEqual(s, { files: 2, dirs: 1, size: 2000, packed: 250 });
    assert.equal(A.ratio(1000, 250), "25%");
    assert.equal(A.ratio(0, 0), "");
    assert.equal(A.ratio(1000, 0), "");
});
