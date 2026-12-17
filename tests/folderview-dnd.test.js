"use strict";
// Folder View drag and drop (6.129.2): files / folders / app entries dropped in are copied (never over an
// existing name), a web link becomes a .desktop Link file; an icon dragged out carries its file's URI.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const F = require("../lib/folderview.js");

test("dropPlan: files to copy, links to make; what is already in the folder is skipped", () => {
    const p = F.dropPlan(["file:///home/u/Tải%20về/a%20b.pdf", "file:///home/u/Desktop/x.txt", "https://example.com/page?q=1",
                          "file:///usr/share/applications/firefox.desktop", "javascript:alert(1)", "", "# comment"], "/home/u/Desktop");
    assert.deepEqual(p.copy, ["/home/u/Tải về/a b.pdf", "/usr/share/applications/firefox.desktop"]);
    assert.deepEqual(p.links, ["https://example.com/page?q=1"]);
});

test("dropPlan: a uri-list text (CRLF), a bare https link in text", () => {
    assert.deepEqual(F.dropPlan("file:///tmp/a\r\nfile:///tmp/b\r\n", "/d").copy, ["/tmp/a", "/tmp/b"]);
    assert.deepEqual(F.dropPlan("http://x.org", "/d").links, ["http://x.org"]);
    assert.deepEqual(F.dropPlan("just words", "/d"), { copy: [], links: [] });
    assert.deepEqual(F.dropPlan(["file:///d"], "/d").copy, [], "the folder itself");
    assert.deepEqual(F.dropPlan(["file:///tmp/%E0%A4%A"], "/d").copy, [], "a broken escape is dropped");
});

test("linkFile: a safe name from the address, a Link entry", () => {
    const l = F.linkFile("https://www.example.com/a/b?c=1");
    assert.equal(l.name, "example.com a b.desktop");
    assert.equal(l.text, "[Desktop Entry]\nType=Link\nName=example.com a b\nURL=https://www.example.com/a/b?c=1\nIcon=text-html\n");
    assert.equal(F.linkFile("https://x.org/" + "z".repeat(200)).name.length <= 88, true);
    assert.equal(F.linkFile("https://x.org/a\nExec=rm").text.indexOf("\nExec="), -1, "no line break gets in");
});

test("COPY_SH copies without writing over a name already there; a folder whole", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fvd-"));
    try {
        const dest = path.join(d, "Desktop"), src = path.join(d, "src");
        fs.mkdirSync(dest); fs.mkdirSync(path.join(src, "dir"), { recursive: true });
        fs.writeFileSync(path.join(src, "a.txt"), "new"); fs.writeFileSync(path.join(src, "dir", "in"), "1");
        fs.writeFileSync(path.join(dest, "a.txt"), "old"); fs.writeFileSync(path.join(dest, "a (1).txt"), "old1");
        const r = spawnSync("sh", ["-c", F.COPY_SH, "sh", dest, path.join(src, "a.txt"), path.join(src, "dir")], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(path.join(dest, "a.txt"), "utf8"), "old");
        assert.equal(fs.readFileSync(path.join(dest, "a (2).txt"), "utf8"), "new");
        assert.equal(fs.readFileSync(path.join(dest, "dir", "in"), "utf8"), "1");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("WRITE_SH writes a new file under a free name", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fvd-"));
    try {
        fs.writeFileSync(path.join(d, "x.org.desktop"), "old");
        spawnSync("sh", ["-c", F.WRITE_SH, "sh", d, "x.org.desktop"], { input: "new\n" });
        assert.equal(fs.readFileSync(path.join(d, "x.org.desktop"), "utf8"), "old");
        assert.equal(fs.readFileSync(path.join(d, "x.org (1).desktop"), "utf8"), "new\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("uriOf: the file URI an icon carries when dragged out", () => {
    assert.equal(F.uriOf("/home/u/Desktop/a b#.txt"), "file:///home/u/Desktop/a%20b%23.txt");
});
