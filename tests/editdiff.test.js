const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const D = require("../lib/editdiff.js");

test("hunks: handles >1200 edits cleanly via patience anchor fallback", () => {
    const a = [];
    const b = [];
    for (let i = 0; i < 1600; i++) {
        a.push("anchor_" + i);
        b.push("anchor_" + i);
        a.push("old_line_" + i);
        b.push("new_line_" + i);
    }
    const hs = D.hunks(a, b);
    assert.ok(hs.length > 1000, "should produce fine-grained hunks instead of collapsing to 1 giant hunk");
    assert.equal(hs[0].a, 1);
    assert.equal(hs[0].an, 1);
    assert.equal(hs[0].bn, 1);
});

test("inlineDiff + inlineHtml: highlights exact changed words and escapes HTML", () => {
    const d = D.inlineDiff("const x = <old> + 1;", "const x = <new> + 1;");
    assert.equal(d.a.some(s => s.changed && s.text.includes("old")), true);
    assert.equal(d.b.some(s => s.changed && s.text.includes("new")), true);
    const html = D.inlineHtml(d.a, "#400", "#fff");
    assert.ok(html.includes("&lt;"));
    assert.ok(html.includes("background-color:#400"));
});

test("applyHunk: copies a hunk left->right and right->left accurately", () => {
    const a = ["one", "two-a", "three"];
    const b = ["one", "two-b", "extra", "three"];
    const hs = D.hunks(a, b);
    assert.equal(hs.length, 1);
    assert.deepEqual(D.applyHunk(a, b, hs[0], "a->b"), ["one", "two-a", "three"]);
    assert.deepEqual(D.applyHunk(a, b, hs[0], "b->a"), ["one", "two-b", "extra", "three"]);
    assert.deepEqual(D.hunkAt(hs, "a", 1), hs[0]);
});

test("merge3 + renderMerge3: auto-merges clean edits and marks real conflicts", () => {
    const base = ["a", "b", "c", "d", "e"];
    const left = ["a-left", "b", "c-left", "d", "e"];
    const right = ["a", "b", "c-right", "d", "e-right"];
    const chunks = D.merge3(base, left, right);
    const conflicts = chunks.filter(c => c.kind === "conflict");
    assert.equal(conflicts.length, 1);
    assert.deepEqual(conflicts[0].left, ["c-left"]);
    assert.deepEqual(conflicts[0].right, ["c-right"]);
    assert.deepEqual(D.renderMerge3(chunks, { 0: "left" }), ["a-left", "b", "c-left", "d", "e-right"]);
    assert.deepEqual(D.renderMerge3(chunks, { 0: "right" }), ["a-left", "b", "c-right", "d", "e-right"]);
    assert.deepEqual(D.renderMerge3(chunks, { 0: "both" }), ["a-left", "b", "c-left", "c-right", "d", "e-right"]);
});

test("parseConflicts + resolveConflict: parses and resolves git conflict markers", () => {
    const lines = ["top", "<<<<<<< HEAD", "ours", "=======", "theirs", ">>>>>>> feat", "bot"];
    const cs = D.parseConflicts(lines);
    assert.equal(cs.length, 1);
    assert.equal(cs[0].leftLabel, "HEAD");
    assert.equal(cs[0].rightLabel, "feat");
    assert.deepEqual(D.resolveConflict(lines, cs[0], "left"), ["top", "ours", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, cs[0], "right"), ["top", "theirs", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, cs[0], "both"), ["top", "ours", "theirs", "bot"]);
});

test("dirDiffArgv + parseDirDiff: compares 2 and 3 directories on real files", t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sell-dirdiff-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const a = path.join(tmp, "a"), b = path.join(tmp, "b"), c = path.join(tmp, "c");
    for (const d of [a, b, c]) fs.mkdirSync(d);
    fs.writeFileSync(path.join(a, "same.txt"), "hello");
    fs.writeFileSync(path.join(b, "same.txt"), "hello");
    fs.writeFileSync(path.join(c, "same.txt"), "hello");
    fs.writeFileSync(path.join(a, "mod.txt"), "v1");
    fs.writeFileSync(path.join(b, "mod.txt"), "v2");
    fs.writeFileSync(path.join(c, "mod.txt"), "v1");
    fs.writeFileSync(path.join(a, "onlyA.txt"), "a");
    fs.writeFileSync(path.join(c, "onlyC.txt"), "c");

    const argv2 = D.dirDiffArgv(a, b);
    const r2 = spawnSync(argv2[0], argv2.slice(1), { encoding: "utf8" });
    assert.equal(r2.status, 0);
    const d2 = D.parseDirDiff(r2.stdout, false);
    assert.equal(d2.find(x => x.rel === "same.txt").status, "same");
    assert.equal(d2.find(x => x.rel === "mod.txt").status, "changed");
    assert.equal(d2.find(x => x.rel === "onlyA.txt").status, "leftOnly");

    const argv3 = D.dirDiffArgv(a, b, c);
    const r3 = spawnSync(argv3[0], argv3.slice(1), { encoding: "utf8" });
    assert.equal(r3.status, 0);
    const d3 = D.parseDirDiff(r3.stdout, true);
    assert.equal(d3.find(x => x.rel === "same.txt").status, "same");
    assert.equal(d3.find(x => x.rel === "mod.txt").status, "changed");
    assert.equal(d3.find(x => x.rel === "onlyC.txt").status, "thirdOnly");
});

test("parseGitStatus + gitShowArgv: parses porcelain v1 and rejects path traversal", () => {
    const raw = "#root\n/repo\n#status\n M src/a.js\n?? new.txt\nUU conflict.txt\n D gone.txt\n";
    const s = D.parseGitStatus(raw);
    assert.equal(s.root, "/repo");
    assert.equal(s.files.length, 4);
    assert.equal(s.files[0].status, "modified");
    assert.equal(s.files[1].status, "untracked");
    assert.equal(s.files[2].status, "conflict");
    assert.equal(s.files[3].status, "deleted");
    assert.deepEqual(D.gitShowArgv("/repo", "src/a.js"), ["git", "-C", "/repo", "show", "HEAD:src/a.js"]);
    assert.equal(D.gitShowArgv("/repo", "../etc/passwd"), null);
});

test("G1+G3: parseGitStatus handles -z NUL-delimited UTF-8 Vietnamese names and renames", () => {
    const raw = "#root\n/repo\n#status\n?? tên tiếng Việt.txt\0R  mới.js\0cũ.js\0 M src/a.js\0";
    const s = D.parseGitStatus(raw);
    assert.equal(s.root, "/repo");
    assert.equal(s.files.length, 3);
    assert.equal(s.files[0].path, "tên tiếng Việt.txt");
    assert.equal(s.files[1].path, "mới.js");
    assert.equal(s.files[1].origPath, "cũ.js");
    assert.equal(s.files[1].status, "renamed");
    assert.equal(s.files[2].path, "src/a.js");
});

test("G2: parseConflicts + resolveConflict handle diff3/zdiff3 ||||||| base section", () => {
    const lines = ["top", "<<<<<<< HEAD", "ours", "||||||| base", "orig", "=======", "theirs", ">>>>>>> feat", "bot"];
    const cs = D.parseConflicts(lines);
    assert.equal(cs.length, 1);
    assert.deepEqual(cs[0].left, ["ours"]);
    assert.deepEqual(cs[0].base, ["orig"]);
    assert.deepEqual(cs[0].right, ["theirs"]);
    assert.deepEqual(D.resolveConflict(lines, cs[0], "left"), ["top", "ours", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, cs[0], "base"), ["top", "orig", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, cs[0], "right"), ["top", "theirs", "bot"]);
});
