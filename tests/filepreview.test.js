const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const P = require("../lib/filepreview.js");

test("kindOf: image / pdf / text by extension, the rest probed as text; only absolute paths", () => {
    assert.equal(P.kindOf("/h/a.PNG"), "image");
    assert.equal(P.kindOf("/h/a.webp"), "image");
    assert.equal(P.kindOf("/h/doc.pdf"), "pdf");
    assert.equal(P.kindOf("/h/notes.md"), "text");
    assert.equal(P.kindOf("/h/Makefile"), "text");
    assert.equal(P.kindOf("/h/x.mkv"), "");          // media / archives: no preview
    assert.equal(P.kindOf("/h/x.zip"), "");
    assert.equal(P.kindOf("rel/a.png"), "");
    assert.equal(P.kindOf(""), "");
});

test("parse: stat line, then the body by kind", () => {
    assert.deepEqual(P.parse("@stat 2048 1700000000\n@text\nline 1\nline 2\n"), { state: "text", size: 2048, mtime: 1700000000000, text: "line 1\nline 2", png: "" });
    assert.deepEqual(P.parse("@stat 5 1\n@png /c/k.png\n"), { state: "png", size: 5, mtime: 1000, text: "", png: "/c/k.png" });
    assert.equal(P.parse("@stat 5 1\n@binary\n").state, "binary");
    assert.equal(P.parse("@missing\n").state, "missing");
    assert.equal(P.parse("@stat 5 1\n@nopdftoppm\n").state, "nopdftoppm");
    assert.equal(P.parse("@stat 5 1\n").state, "image");     // an image: only the stat
    assert.equal(P.parse("").state, "missing");
    const long = "x".repeat(10) + "\n";
    assert.equal(P.parse("@stat 1 1\n@text\n" + long.repeat(100)).text.split("\n").length, P.MAX_LINES);
});

test("PREVIEW_SH: text, binary, missing, PDF without pdftoppm, from real files", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-pv-"));
    try {
        const txt = path.join(d, "a.txt"), bin = path.join(d, "b.dat"), pdf = path.join(d, "c.pdf");
        fs.writeFileSync(txt, "hello\nworld\n");
        fs.writeFileSync(bin, Buffer.from([0, 1, 2, 0, 255, 0, 7]));
        fs.writeFileSync(pdf, "%PDF-1.4 not really");
        const run = (f, k, env) => P.parse(spawnSync("/bin/sh", ["-c", P.PREVIEW_SH, "sh", f, k, path.join(d, "cache")],
            { encoding: "utf8", env: env || process.env }).stdout);
        const t = run(txt, "text");
        assert.equal(t.state, "text");
        assert.equal(t.text, "hello\nworld");
        assert.equal(t.size, 12);
        assert.equal(run(bin, "text").state, "binary");
        assert.equal(run(path.join(d, "none"), "text").state, "missing");
        // a broken PDF: no page, no cache file left (only where pdftoppm is installed)
        if (spawnSync("sh", ["-c", "command -v pdftoppm"]).status === 0) {
            assert.equal(run(pdf, "pdf").state, "fail");
            assert.deepEqual(fs.readdirSync(path.join(d, "cache")), []);
        }
        // no pdftoppm on PATH → said so
        const bindir = path.join(d, "bin");
        fs.mkdirSync(bindir);
        for (const t of ["stat", "head", "file", "mkdir", "md5sum", "cut", "find", "timeout"]) {
            const w = spawnSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).stdout.trim();
            if (w) fs.symlinkSync(w, path.join(bindir, t));
        }
        assert.equal(run(pdf, "pdf", { PATH: bindir }).state, "nopdftoppm");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("argv: only for an absolute path of a kind with a preview", () => {
    assert.deepEqual(P.argv("/h/a.txt", "/c"), ["sh", "-c", P.PREVIEW_SH, "sh", "/h/a.txt", "text", "/c"]);
    assert.equal(P.argv("/h/a.mkv", "/c"), null);
    assert.equal(P.argv("-x.txt", "/c"), null);
});

test("uriOf: a file:// URI with each path part percent-encoded (6.105.2 drag)", () => {
    assert.equal(P.uriOf("/home/u/a b/Ảnh #1.png"), "file:///home/u/a%20b/%E1%BA%A2nh%20%231.png");
    assert.equal(P.uriOf("/x/50%.txt"), "file:///x/50%25.txt");
    assert.equal(P.uriOf("rel/a"), "");
    assert.equal(P.uriOf(""), "");
});
