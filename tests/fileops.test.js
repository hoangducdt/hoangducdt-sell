const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/fileops.js");
const { spawnSync } = require("node:child_process");
const spawnOk = c => require("node:child_process").spawnSync("sh", ["-c", "command -v " + c]).status === 0;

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
        { kind: "move", groups: [{ dir: "/a", src: ["/b/x", "/b/z"], names: ["x", "z"] }, { dir: "/c", src: ["/b/y"], names: ["y"] }] });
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

test("restoreArgv: the trash is read once, not once per item: 20 items out of a trash of 600 come back in well under the old 15 s", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-trash-many "));
    try {
        const data = path.join(d, "data"), trash = path.join(data, "Trash"), home = path.join(d, "w");
        fs.mkdirSync(path.join(trash, "files"), { recursive: true });
        fs.mkdirSync(path.join(trash, "info"), { recursive: true });
        fs.mkdirSync(home);
        for (let i = 0; i < 600; i++) {
            const name = "t%" + i + ".txt";
            fs.writeFileSync(path.join(trash, "files", name), String(i));
            fs.writeFileSync(path.join(trash, "info", name + ".trashinfo"), "[Trash Info]\nPath=" + (home + "/" + name).split("/").map(encodeURIComponent).join("/") + "\nDeletionDate=2026-01-01T10:00:00\n");
        }
        const want = Array.from({ length: 20 }, (_, i) => home + "/t%" + (i * 30) + ".txt");
        const a = O.restoreArgv(path.join(__dirname, ".."), want);
        const t0 = Date.now();
        const r = spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, XDG_DATA_HOME: data } });
        const took = Date.now() - t0;
        assert.equal(r.status, 0, r.stderr);
        for (const w of want) assert.ok(fs.existsSync(w), w);
        assert.equal(fs.readdirSync(path.join(trash, "info")).length, 580);
        assert.ok(took < 5000, "took " + took + " ms");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("cleanName: spaces, tabs and newlines around a typed name are dropped, inside ones kept", () => {
    assert.equal(O.cleanName("  a b.txt \n"), "a b.txt");
    assert.equal(O.cleanName("\ta"), "a");
    assert.equal(O.cleanName(""), "");
    assert.equal(O.nameProblem(O.cleanName("  ")), "empty");
});

test("uriListText: one file URI per line with CRLF, from the percent-encoded paths the helper uses", () => {
    assert.equal(O.uriListText(["/a/x%20y", "/b/%FF"]), "file:///a/x%20y\r\nfile:///b/%FF\r\n");
    assert.equal(O.uriListText(["rel", ""]), "");
});

test("parseClipRead: GNOME's list keeps cut or copy, a URI list is a copy; comments, other schemes and other hosts are dropped; paths come out as the helper writes them", () => {
    assert.deepEqual(O.parseClipRead("G\ncut\nfile:///a/x%20y\nfile:///b/c\n"), { how: "cut", paths: ["/a/x%20y", "/b/c"] });
    assert.deepEqual(O.parseClipRead("G\ncopy\nfile:///a/b\n"), { how: "copy", paths: ["/a/b"] });
    assert.deepEqual(O.parseClipRead("U\n# from somewhere\r\nfile:///a/b%28c%29\r\nhttps://x.org/y\r\nfile://other/z\r\nfile://localhost/l\r\n"), { how: "copy", paths: ["/a/b(c)", "/l"] });
    assert.deepEqual(O.parseClipRead("U\nfile:///a/T%c3%aan%20%e1%bb%87\n"), { how: "copy", paths: ["/a/T%C3%AAn%20%E1%BB%87"] });
    assert.deepEqual(O.parseClipRead("U\nfile:///a/x y\n"), { how: "copy", paths: ["/a/x%20y"] });
    assert.deepEqual(O.parseClipRead(""), { how: "", paths: [] });
    assert.deepEqual(O.parseClipRead("G\nsteal\nfile:///a\n"), { how: "", paths: [] });
});

test("clipReadArgv: sh first, asks wl-paste for GNOME's list before a plain URI list", () => {
    const a = O.clipReadArgv();
    assert.equal(a[0], "sh");
    assert.ok(a[2].indexOf("x-special/gnome-copied-files") < a[2].indexOf("text/uri-list"));
});

test("clipWriteArgv / uriListText: wl-copy gets the list on stdin, so thousands of paths never hit the 128 KiB argument limit (B3)", () => {
    assert.deepEqual(O.clipWriteArgv(), ["wl-copy", "-t", "text/uri-list"]);
    assert.equal(O.uriListText(["/a/x%20y"]), "file:///a/x%20y\r\n");
    const many = Array.from({ length: 5000 }, (_, i) => "/home/user/Pictures/holiday-2026/a-rather-long-file-name-" + i + ".jpg");
    const text = O.uriListText(many);
    assert.ok(Buffer.byteLength(text) > 131072, "the list itself is over one argument's limit");
    const r = spawnSync("sh", ["-c", "wc -c"], { input: text, encoding: "utf8" });
    assert.equal(Number(r.stdout.trim()), Buffer.byteLength(text), "all of it gets through a pipe");
    assert.ok(JSON.stringify(O.clipWriteArgv()).length < 100);
});

test("pickPaste: our own list wins while it has not reached the system clipboard (still writing, or the write failed) (B3)", () => {
    const own = O.shared(O.clip("copy", ["/a/new1", "/a/new2"]), false);
    assert.deepEqual(O.pickPaste(own, { how: "cut", paths: ["/a/old.txt"] }), own, "never the stale cut of before");
    const sent = O.shared(own, true);
    assert.deepEqual(O.pickPaste(sent, { how: "cut", paths: ["/a/old.txt"] }), O.clip("cut", ["/a/old.txt"]), "once it is there, a later copy elsewhere wins");
    assert.deepEqual(O.pickPaste(O.shared(O.clip("", []), false), { how: "copy", paths: ["/b/z"] }), O.clip("copy", ["/b/z"]));
});

test("pickPaste: our own cut wins while the system clipboard still holds the same files; files copied in another app win otherwise", () => {
    const own = O.clip("cut", ["/a/x", "/a/y"]);
    assert.deepEqual(O.pickPaste(own, { how: "copy", paths: ["/a/y", "/a/x"] }), own);
    assert.deepEqual(O.pickPaste(own, { how: "", paths: [] }), own);
    assert.deepEqual(O.pickPaste(own, { how: "copy", paths: ["/b/z"] }), O.clip("copy", ["/b/z"]));
    assert.deepEqual(O.pickPaste(O.clip("", []), { how: "cut", paths: ["/b/z"] }), O.clip("cut", ["/b/z"]));
    assert.deepEqual(O.pickPaste(O.clip("", []), { how: "", paths: [] }), O.clip("", []));
});

test("templatesArgv / parseTemplates: the files right in the templates folder, natural order, hidden and non-text names left out, paths as the helper writes them", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { execFileSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-tpl "));
    try {
        for (const n of ["Báo cáo 10.odt", "Báo cáo 9.odt", ".hidden", "a%b.txt"]) fs.writeFileSync(path.join(d, n), "");
        fs.mkdirSync(path.join(d, "folder"));
        const a = O.templatesArgv(d);
        assert.equal(a[0], "sh");
        const out = execFileSync(a[0], a.slice(1), { encoding: "utf8" });
        const t = O.parseTemplates(out, "/T%20x", require("../lib/filebrowser.js").natural);
        assert.deepEqual(t.map(x => x.name), ["a%b.txt", "Báo cáo 9.odt", "Báo cáo 10.odt"]);
        assert.equal(t[0].path, "/T%20x/a%25b.txt");
        assert.equal(t[1].path, "/T%20x/B%C3%A1o%20c%C3%A1o%209.odt");
        const gone = O.templatesArgv(path.join(d, "nope"));
        assert.equal(execFileSync(gone[0], gone.slice(1), { encoding: "utf8" }), "");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("newMenu: folder and empty text file, then each template by its own name", () => {
    assert.deepEqual(O.newMenu([]).map(i => i.key), ["new:folder", "new:file"]);
    const m = O.newMenu([{ name: "Báo cáo.odt", path: "/T/B%C3%A1o%20c%C3%A1o.odt" }]);
    assert.deepEqual(m.map(i => i.key || "sep"), ["new:folder", "new:file", "sep", "tpl:/T/B%C3%A1o%20c%C3%A1o.odt"]);
    assert.equal(m[3].text, "Báo cáo.odt");
});

test("newFileArgv: makes an empty file without ever writing over one that exists", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-new "));
    try {
        const run = n => { const a = O.newFileArgv(d, n); return spawnSync(a[0], a.slice(1)).status; };
        assert.equal(run("-a b.txt"), 0);
        assert.equal(fs.readFileSync(path.join(d, "-a b.txt"), "utf8"), "");
        fs.writeFileSync(path.join(d, "keep.txt"), "data");
        assert.notEqual(run("keep.txt"), 0);
        assert.equal(fs.readFileSync(path.join(d, "keep.txt"), "utf8"), "data");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("newFileArgv: says why it failed, a read-only folder is not reported as a name that exists", { skip: process.getuid && process.getuid() === 0 ? "root writes anywhere" : false }, () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-ro "));
    const why = (dir, n) => { const a = O.newFileArgv(dir, n); return O.newFileError(spawnSync(a[0], a.slice(1)).status); };
    try {
        fs.writeFileSync(path.join(d, "keep.txt"), "data");
        fs.symlinkSync("nowhere", path.join(d, "dangling"));
        assert.equal(why(d, "keep.txt"), "exists");
        assert.equal(why(d, "dangling"), "exists");
        assert.equal(why(path.join(d, "gone"), "a.txt"), "missing");
        fs.chmodSync(d, 0o500);
        assert.equal(why(d, "a.txt"), "denied");
        assert.equal(O.newFileError(1), "other");
    } finally { fs.chmodSync(d, 0o700); fs.rmSync(d, { recursive: true }); }
});

test("freshName puts the number before the extension of a file name", () => {
    assert.equal(O.freshName("Tài liệu mới.txt", ["Tài liệu mới.txt"]), "Tài liệu mới (2).txt");
    assert.equal(O.freshName(".bashrc", [".bashrc"]), ".bashrc (2)");
});

test("image-rotate.sh: PNG and JPEG turn without loss, an odd-sized JPEG by its EXIF orientation, other types are left untouched", { skip: spawnOk("magick") && spawnOk("jpegtran") && spawnOk("exiv2") ? false : "magick / jpegtran / exiv2 missing" }, () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
    const { spawnSync, execFileSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-rot "));
    try {
        const png = path.join(d, "ả nh.png"), jpg = path.join(d, "a.jpg"), odd = path.join(d, "odd.jpg"), webp = path.join(d, "w.webp");
        execFileSync("magick", ["-size", "4x2", "gradient:red-blue", png]);
        execFileSync("magick", ["-size", "32x16", "gradient:red-blue", jpg]);
        execFileSync("magick", ["-size", "33x17", "gradient:red-blue", odd]);
        execFileSync("magick", ["-size", "4x2", "xc:red", webp]);
        fs.chmodSync(png, 0o640);
        const size = f => execFileSync("magick", ["identify", "-format", "%wx%h", f], { encoding: "utf8" });
        const hash = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
        const run = (how, files) => { const a = O.rotateArgv(path.join(__dirname, ".."), how, files); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }).status; };
        assert.equal(run("right", [png, jpg]), 0);
        assert.equal(size(png), "2x4");
        assert.equal(size(jpg), "16x32");
        assert.equal(fs.statSync(png).mode & 0o777, 0o640);
        assert.equal(run("left", [png]), 0);
        assert.equal(size(png), "4x2");
        const orient = f => execFileSync("exiv2", ["-q", "-K", "Exif.Image.Orientation", "-Pv", f], { encoding: "utf8" }).trim();
        const pixels = f => execFileSync("magick", [f, "-strip", "rgb:-"]).toString("base64");
        const oddPixels = pixels(odd);
        fs.utimesSync(odd, new Date(2020, 0, 1), new Date(2020, 0, 1));
        assert.equal(run("right", [odd]), 0, "a JPEG that cannot turn cleanly turns by its EXIF orientation");
        assert.ok(fs.statSync(odd).mtimeMs > new Date(2021, 0, 1).getTime(), "a changed file gets a new time, so thumbnails and sync see the change");
        assert.equal(orient(odd), "6");
        assert.equal(pixels(odd), oddPixels);
        assert.equal(run("right", [odd]), 0);
        assert.equal(orient(odd), "3");
        assert.equal(run("left", [odd]), 0);
        assert.equal(orient(odd), "6");
        const keep = hash(webp);
        assert.equal(run("right", [webp]), 3);
        assert.equal(hash(webp), keep);
        assert.deepEqual(fs.readdirSync(d).filter(n => n.startsWith(".")), []);
        assert.notEqual(run("spin", [png]), 0);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("rotatable: JPEG, PNG, BMP, GIF, TIFF with a path the tools can take", () => {
    assert.equal(O.rotatable({ p: "/a/x.jpg", m: "image/jpeg" }), true);
    assert.equal(O.rotatable({ p: "/a/x.png", m: "image/png" }), true);
    assert.equal(O.rotatable({ p: "/a/x.webp", m: "image/webp" }), false);
    assert.equal(O.rotatable({ p: "/a/x%FF.png", m: "image/png" }), false);
    assert.equal(O.rotatable({ p: "/a/d", d: true, m: "image/png" }), false);
    assert.equal(O.rotatable(null), false);
});

test("rotateCommands: rotate left and right for a picture that can turn, nothing otherwise", () => {
    assert.deepEqual(O.rotateCommands({ p: "/a/x.jpg", m: "image/jpeg" }).map(c => c.key), ["rotateLeft", "rotateRight"]);
    assert.deepEqual(O.rotateCommands({ p: "/a/x.webp", m: "image/webp" }), []);
    assert.equal(O.opposite("left"), "right");
    assert.equal(O.opposite("right"), "left");
});

test("dropPlan: from this app a move, from another app a copy; never into itself, a move into its own folder does nothing", () => {
    assert.deepEqual(O.dropPlan(["file:///h/a/x%20y.txt", "file:///h/b/z.txt"], "/h/d", true), { op: "move", src: ["/h/a/x%20y.txt", "/h/b/z.txt"], skipped: 0, foreign: 0 });
    assert.deepEqual(O.dropPlan(["file:///h/a/x.txt"], "/h/d", false), { op: "copy", src: ["/h/a/x.txt"], skipped: 0, foreign: 0 });
    assert.deepEqual(O.dropPlan(["file:///h/d/x.txt"], "/h/d", true), { op: "move", src: [], skipped: 1, foreign: 0 });
    assert.deepEqual(O.dropPlan(["file:///h/d/x.txt"], "/h/d", false), { op: "copy", src: ["/h/d/x.txt"], skipped: 0, foreign: 0 });
    assert.deepEqual(O.dropPlan(["file:///h/d", "file:///h/a"], "/h/d/sub", true), { op: "move", src: ["/h/a"], skipped: 1, foreign: 0 });
    assert.deepEqual(O.dropPlan(["file:///h/a"], "/h/a", false), { op: "copy", src: [], skipped: 1, foreign: 0 });
    assert.deepEqual(O.dropPlan(["https://x.org/a.png", "file://otherhost/a", "file:///h/%E1%BA%A3nh.jpg"], "/h/d", false), { op: "copy", src: ["/h/%E1%BA%A3nh.jpg"], skipped: 0, foreign: 2 });
    assert.deepEqual(O.dropPlan(["file:///h/x.txt"], "rel", true).src, []);
    assert.deepEqual(O.dropPlan(null, "/h/d", true).src, []);
});

test("dragPaths: the dragged item with the rest of the selection when it is picked, else only it", () => {
    assert.deepEqual(O.dragPaths("/h/a", ["/h/a", "/h/b"]), ["/h/a", "/h/b"]);
    assert.deepEqual(O.dragPaths("/h/c", ["/h/a", "/h/b"]), ["/h/c"]);
    assert.equal(O.uriListText(O.dragPaths("/h/a%20b", [])), "file:///h/a%20b\r\n");
});

test("cloudLine / linkLine: keep, stop keeping, free up for many; a link for one", () => {
    assert.deepEqual(JSON.parse(O.cloudLine(4, "keep", ["/o/a", "/o/b"])), { id: 4, op: "cloud", do: "pin", src: ["/o/a", "/o/b"] });
    assert.deepEqual(JSON.parse(O.cloudLine(4, "unkeep", ["/o/a"])), { id: 4, op: "cloud", do: "unpin", src: ["/o/a"] });
    assert.deepEqual(JSON.parse(O.cloudLine(4, "free", ["/o/a"])), { id: 4, op: "cloud", do: "free", src: ["/o/a"] });
    assert.equal(O.cloudLine(4, "keep", []), "");
    assert.equal(O.cloudLine(4, "nuke", ["/o/a"]), "");
    assert.deepEqual(JSON.parse(O.linkLine(5, "linkEdit", "/o/a")), { id: 5, op: "cloud", do: "shareEdit", path: "/o/a" });
    assert.deepEqual(JSON.parse(O.linkLine(5, "linkView", "/o/a")), { id: 5, op: "cloud", do: "share", path: "/o/a" });
    assert.deepEqual(JSON.parse(O.linkLine(5, "web", "/o/a")), { id: 5, op: "cloud", do: "web", path: "/o/a" });
    assert.equal(O.linkLine(5, "free", "/o/a"), "");
});

test("cloudBadge: a small mark per sync state, nothing off the cloud drive", () => {
    assert.deepEqual(O.cloudBadge({ c: "online" }), { icon: "cloud", label: "Chỉ trên mạng", tone: "plain", fill: 0 });
    assert.deepEqual(O.cloudBadge({ c: "partial" }), { icon: "cloud", label: "Chỉ trên mạng", tone: "plain", fill: 0 });
    assert.deepEqual(O.cloudBadge({ c: "available" }), { icon: "check_circle", label: "Có sẵn trên máy", tone: "good", fill: 0 });
    assert.deepEqual(O.cloudBadge({ c: "pinned", k: true }), { icon: "check_circle", label: "Luôn giữ trên máy", tone: "good", fill: 1 });
    assert.deepEqual(O.cloudBadge({ c: "dirty" }), { icon: "sync", label: "Đang đồng bộ", tone: "plain", fill: 0 });
    assert.deepEqual(O.cloudBadge({ c: "local" }), { icon: "sync", label: "Đang đồng bộ", tone: "plain", fill: 0 });
    assert.deepEqual(O.cloudBadge({ c: "conflict" }), { icon: "error", label: "Xung đột", tone: "bad", fill: 1 });
    assert.equal(O.cloudBadge({}), null);
    assert.equal(O.cloudBadge(null), null);
});

test("cloudItems: keep or stop keeping, free up when there is something here, links for one item already uploaded", () => {
    assert.deepEqual(O.cloudItems([{ c: "online" }]), ["keep", "linkView", "linkEdit", "web"]);
    assert.deepEqual(O.cloudItems([{ c: "available" }]), ["keep", "free", "linkView", "linkEdit", "web"]);
    assert.deepEqual(O.cloudItems([{ c: "pinned", k: true }, { c: "pinned", k: true, d: true }]), ["unkeep", "free"]);
    assert.deepEqual(O.cloudItems([{ c: "pinned", k: true }, { c: "online" }]), ["keep", "free"]);
    assert.deepEqual(O.cloudItems([{ c: "online", d: true }]), ["keep", "free", "linkView", "linkEdit", "web"]);
    assert.deepEqual(O.cloudItems([{ c: "local" }]), ["keep", "free"]);
    assert.deepEqual(O.cloudItems([{ c: "online" }, {}]), []);
    assert.deepEqual(O.cloudItems([]), []);
});

test("errorKey: cloud drive codes have their own words", () => {
    assert.equal(O.errorKey("unsent"), "Có tệp sửa ở đây chưa tải lên nên chưa giải phóng được");
    assert.equal(O.errorKey("kept"), "Đã giữ bản cũ");
    assert.equal(O.errorKey("notcloud"), "Mục này không nằm trên ổ đám mây");
    assert.equal(O.errorKey("nolink"), "Chưa lấy được liên kết, thử lại sau");
});

test("statusLine: ask the cloud drive that holds this folder how syncing goes", () => {
    assert.deepEqual(JSON.parse(O.statusLine(9, "/o/a")), { id: 9, op: "cloud", do: "status", path: "/o/a" });
    assert.equal(O.statusLine(9, "rel"), "");
});

test("clash questions from two jobs wait in line: each job gets its own answer, a finished job's question goes away", () => {
    let q = O.askLater([], { id: 1, name: "a" });
    q = O.askLater(q, { id: 2, name: "b" });
    assert.deepEqual(q.map(c => c.id), [1, 2]);
    q = O.askLater(q, { id: 1, name: "c" });
    assert.deepEqual(q.map(c => c.name), ["c", "b"]);
    assert.deepEqual(O.askDone(q, 1).map(c => c.id), [2]);
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /readonly property var clash: clashes\.length \? clashes\[0\] : null/);
    assert.match(w, /function answer\(how: string, all: bool\): void \{ if \(clash\) \{ backend\.send\(O\.answerLine\(clash\.id, how, all\)\); clashes = O\.askDone\(clashes, clash\.id\); \} \}/);
});

test("undoFor move: each item goes back under the name it had, in one move, so nothing depends on how the way back went", () => {
    assert.deepEqual(O.undoFor({ op: "move", made: [{ from: "/a/x", to: "/b/x%20(2)" }, { from: "/a/y%FF", to: "/b/y%FF" }] }),
        { kind: "move", groups: [{ dir: "/a", src: ["/b/x%20(2)", "/b/y%FF"], names: ["x", "y%FF"] }] });
    assert.deepEqual(JSON.parse(O.copyLine(3, "move", ["/b/x%20(2)"], "/a", ["x"])), { id: 3, op: "move", src: ["/b/x%20(2)"], dir: "/a", names: ["x"] });
    assert.equal(O.copyLine(3, "move", ["/b/x", "/b/y"], "/a", ["x"]), "");
    assert.deepEqual(JSON.parse(O.copyLine(3, "copy", ["/b/x"], "/a")), { id: 3, op: "copy", src: ["/b/x"], dir: "/a" });
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /_start\("move", O\.copyLine\(backend\.nextId\+\+, "move", g\.src, g\.dir, g\.names\), \{ undone: run \}\)/);
    assert.ok(!/renamesAfter|job\.then/.test(w));
});

test("trash: each item goes on its own and says so, so the ones that made it are remembered for undo even when one fails", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fo-trash-each "));
    try {
        const bin = path.join(d, "bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "gio"), '#!/bin/sh\n[ "$1" = trash ] && [ "$2" = -- ] || exit 9\ncase $3 in *bad*) exit 1 ;; esac\nexit 0\n', { mode: 0o755 });
        const t = O.trashArgv(["/a/x y", "/a/bad", "/b"]);
        const r = spawnSync(t[0], t.slice(1), { encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH } });
        assert.notEqual(r.status, 0);
        assert.deepEqual(O.trashed(["/a/x y", "/a/bad", "/b"], r.stdout), { gone: ["/a/x y", "/b"], left: ["/a/bad"] });
    } finally { fs.rmSync(d, { recursive: true }); }
    assert.deepEqual(O.trashed(["/a"], ""), { gone: [], left: ["/a"] });
    assert.deepEqual(O.trashed(["/a"], "7\nx\n"), { gone: [], left: ["/a"] });
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /const r = O\.trashed\(paths, out\.text\);/);
    assert.match(w, /if \(keep && r\.gone\.length\) root\._remember\(O\.undoFor\(\{ op: "trash", paths: r\.gone \}\)\);/);
});

test("undo of something made asks again when it changed since: stamps taken when it was made must match the ones taken now", () => {
    assert.equal(O.sameStamps(["a", "b"], ["a", "b"]), true);
    assert.equal(O.sameStamps(["a", "b"], ["a", "c"]), false);
    assert.equal(O.sameStamps(["a"], ["a", "b"]), false);
    assert.equal(O.sameStamps(null, ["a"]), false);
    assert.equal(O.sameStamps(["", "b"], ["", "b"]), false);
    assert.equal(O.sameStamps([], []), false, "two stampings that both failed are not a match");
    const keys = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(keys, /else if \(ctrl && k === Qt\.Key_Z\) \{ if \(!e\.isAutoRepeat\) win\.write\("undo", null\); \}/);
    const fs = require("node:fs"), path = require("node:path");
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /if \(step && step\.kind === "trash"\) _stamp\(step, false\);/);
    assert.match(w, /if \(O\.sameStamps\(ask\.step\.stamps, stamps\) \|\| root\.armed === ask\.step\.key\)/);
    const h = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesHelper.qml"), "utf8");
    assert.match(h, /else if \(m\.ev === "stamps"\) stamped\(m\.id, m\.stamps \|\| \[\]\);/);
    assert.deepEqual(require("../lib/filebrowser.js").settled([3], { ev: "stamps", id: 3 }), []);
});

test("a trash asked for while another runs waits its turn, and 'Undone' is said only once the undo really finished", () => {
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /if \(trasher\.running\) \{ trashLater = trashLater\.concat\(\[\{ paths: paths, keep: keep !== false, undoing: undoing === true \}\]\); return; \}/);
    assert.match(w, /Qt\.callLater\(root\._trashNext\)/);
    const undo = w.slice(w.indexOf("function undo(): void {"), w.indexOf("Connections {"));
    assert.ok(!/said\(I18n\.tr\("Đã hoàn tác"\)\)/.test(undo), "undo() no longer says it is done before it is");
    assert.match(w, /if \(!keep && code === 0\) root\.said\(I18n\.tr\("Đã hoàn tác"\)\);/);
});

test("the trash queue keeps the paths as they were given, so a name like a%2520b is not decoded twice into another file; an undo in several groups says 'Undone' only when every group went through whole", () => {
    const B = require("../lib/filebrowser.js");
    assert.equal(B.realPath(B.realPath("/d/a%2520b")), "/d/a b", "decoding twice reaches a different file");
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FileJobs.qml"), "utf8");
    assert.match(w, /trashLater = trashLater\.concat\(\[\{ paths: paths, keep: keep !== false, undoing: undoing === true \}\]\)/);
    assert.match(w, /else if \(step\.kind === "move"\) \{ const run = _undoRun\(step\.groups\.length\); for \(const g of step\.groups\) _start\("move", O\.copyLine\(backend\.nextId\+\+, "move", g\.src, g\.dir, g\.names\), \{ undone: run \}\); \}/);
    assert.match(w, /if \(job\.undone\) root\._undoPart\(job\.undone, !failed\.length && !m\.cancelled && !\(m\.skipped > 0\)\);/);
    assert.deepEqual(O.undoPart({ left: 2, ok: true }, true), { left: 1, ok: true });
    assert.deepEqual(O.undoPart({ left: 1, ok: true }, false), { left: 0, ok: false });
    assert.deepEqual(O.undoPart({ left: 1, ok: false }, true), { left: 0, ok: false }, "a group that failed earlier keeps the run failed");
    assert.match(w, /if \(r\.left === 0 && r\.ok\) said\(I18n\.tr\("Đã hoàn tác"\)\);/);
});

const prog = (bytes, files, more) => Object.assign({ bytes, allBytes: 1000e6, files, allFiles: 100, name: "x" }, more);
test("track: speed over the last seconds, time left once it is steady, the speed over the last half minute", () => {
    let t = null;
    for (let i = 0; i <= 50; i++) t = O.track(t, prog(i * 10e6, i), 1000 + i * 100);
    assert.equal(Math.round(t.rate / 1e6), 100);
    assert.equal(Math.round(t.left), 5);
    assert.equal(t.trail.length, 10, "one sample every half second");
    assert.ok(t.trail.every(v => Math.round(v / 1e6) === 100));
    for (let i = 51; i <= 500; i++) t = O.track(t, prog(i * 1e6 + 450e6, 50), 1000 + i * 100);
    assert.equal(t.trail.length, O.TRAIL, "only the last half minute");
    for (let i = 0; i <= 50; i++) t = O.track(i ? t : null, prog(i * 10e6, i), 1000 + i * 100);
    assert.deepEqual([t.share, t.worked, t.files, t.allFiles], [0.5, 5000, 50, 100]);
    const pts = O.trailPoints(t, 300, 60);
    assert.deepEqual([pts[0].x, pts[pts.length - 1].x], [0, 300]);
    assert.ok(pts.every(p => p.y >= 0 && p.y <= 60));
    assert.deepEqual(O.trailPoints(null, 300, 60), []);
    assert.equal(O.track(null, prog(0, 0), 5).left, -1);
});
test("track: a pause or a question does not count as slow work", () => {
    let t = null;
    for (let i = 0; i <= 20; i++) t = O.track(t, prog(i * 10e6, i), i * 100);
    t = O.rested(t);
    for (let i = 21; i <= 40; i++) t = O.track(t, prog(i * 10e6, i), 600000 + i * 100);
    assert.equal(Math.round(t.rate / 1e6), 100);
    assert.equal(t.worked, 3900);
});
test("track: empty files are timed by their number, the last write to the disk has no time left, an amount that goes back is not a speed", () => {
    let t = null;
    for (let i = 0; i <= 50; i++) t = O.track(t, { bytes: 0, allBytes: 0, files: i, allFiles: 100, name: "e" }, i * 100);
    assert.equal(Math.round(t.left), 5);
    assert.equal(O.track(t, { bytes: 0, allBytes: 0, files: 100, allFiles: 100, flushing: true }, 5100).left, -1);
    t = O.track(O.track(null, prog(50e6, 1), 0), prog(10e6, 1), 1000);
    assert.equal(t.rate, 0);
});
test("worthTelling: only long work, only when the window is not in front", () => {
    assert.equal(O.worthTelling({ op: "copy" }, { worked: 20000 }, false), true);
    assert.equal(O.worthTelling({ op: "copy" }, { worked: 20000 }, true), false);
    assert.equal(O.worthTelling({ op: "copy" }, { worked: 2000 }, false), false);
    assert.equal(O.worthTelling({ op: "mkdir" }, { worked: 20000 }, false), false);
    assert.equal(O.worthTelling({ op: "copy" }, undefined, false), false);
});
test("copyLine asks for a check only when wanted, pauseLine stops and goes on", () => {
    assert.deepEqual(JSON.parse(O.copyLine(3, "copy", ["/a"], "/b", null, true)), { id: 3, op: "copy", src: ["/a"], dir: "/b", check: true });
    assert.equal(JSON.parse(O.pauseLine(4, true)).op + JSON.parse(O.pauseLine(4, false)).op, "pauseresume");
});

test("each piece of work has its own card, its own pause and its own stop", () => {
    const fs = require("node:fs"), path = require("node:path"), at = f => fs.readFileSync(path.join(__dirname, "../modules/apps/files", f), "utf8");
    const jobs = at("FileJobs.qml"), card = at("JobCard.qml"), stack = at("JobStack.qml");
    assert.match(jobs, /function pause\(id: int, on: bool\): void/);
    assert.match(jobs, /function cancel\(id: int\): void \{ if \(jobs\[id\]\) backend\.send\(O\.cancelLine\(id\)\); \}/);
    assert.doesNotMatch(jobs, /for \(const id in jobs\)/);
    assert.match(card, /root\.jobs\.pause\(root\.jobId, !root\.paused\)/);
    assert.match(card, /root\.jobs\.cancel\(root\.jobId\)/);
    assert.match(stack, /model: ScriptModel \{ values: root\.jobs\.ids \}/);
    assert.deepEqual(["copy", "move", "pack", "mkdir"].map(O.pausable), [true, true, false, false]);
});
test("leftText: seconds, then minutes, then hours, never zero", () => {
    assert.deepEqual([0, 0.2, 3, 9.1, 11, 31, 58, 61, 3599, 3600, 3700, 7300].map(O.leftText), [
        ["còn %1 giây", 1], ["còn %1 giây", 1], ["còn %1 giây", 3], ["còn %1 giây", 10], ["còn %1 giây", 15], ["còn %1 giây", 35],
        ["còn %1 phút", 1], ["còn %1 phút", 2], ["còn %1 giờ", 1], ["còn %1 giờ", 1], ["còn %1 giờ %2 phút", 1, 2], ["còn %1 giờ %2 phút", 2, 2]]);
    assert.equal(O.leftText(-1), null);
    for (const k of ["còn %1 giây", "còn %1 phút", "còn %1 giờ", "còn %1 giờ %2 phút"]) assert.ok(require("../lib/i18n.js").DICT[k], k);
});
test("jobPlaces: where the work comes from and goes to, read from its own request", () => {
    assert.deepEqual(O.jobPlaces(O.copyLine(1, "copy", ["/a/b/x", "/a/b/y"], "/m/USB")), { from: "/a/b", to: "/m/USB" });
    assert.deepEqual(O.jobPlaces(O.copyLine(1, "copy", ["/x"], "/m")), { from: "/", to: "/m" });
    assert.deepEqual(O.jobPlaces(O.mkdirLine(1, "/m", "n")), { from: "", to: "/m" });
    assert.deepEqual(O.jobPlaces(""), { from: "", to: "" });
});
