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

test("lineEdit: only the changed lines are replaced, the end of the file keeps its own newline", () => {
    const T = require("../lib/textbuf.js");
    const cases = [["a\nb\nc\n", "a\nX\nc\n"], ["a\nb\n", "a\nb\nc\n"], ["a\nb\nc", "a"], ["a\nb", "a\nb\n"], ["a\nb\n", "a\nb"], ["", "x\ny\n"], ["x\ny\n", ""], ["a\na\na\n", "a\na\n"]];
    for (const [from, to] of cases) {
        const buf = T.create(from), e = D.lineEdit(from.split("\n"), to.split("\n"));
        T.change(buf, [T.caret(0, 0)], [e], () => [T.caret(e.from.l, e.from.c)], "");
        assert.equal(T.text(buf), to, JSON.stringify([from, to, e]));
    }
    assert.equal(D.lineEdit(["a", ""], ["a", ""]), null);
});

test("folders: two unreadable files are not called the same, links and odd names count, writing over a file is marked", t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-dirs-"));
    t.after(() => { fs.chmodSync(path.join(dir, "A/kín"), 0o600); fs.chmodSync(path.join(dir, "B/kín"), 0o600); fs.rmSync(dir, { recursive: true, force: true }); });
    for (const s of ["A", "B"]) { fs.mkdirSync(path.join(dir, s)); fs.writeFileSync(path.join(dir, s, "kín"), s, { mode: 0o000 }); fs.symlinkSync("đích " + s, path.join(dir, s, "liên kết")); }
    fs.writeFileSync(path.join(dir, "A", "tab\tvà\nxuống dòng"), "x");
    const argv = D.dirDiffArgv(path.join(dir, "A"), path.join(dir, "B"));
    const got = D.parseDirDiff(spawnSync(argv[0], argv.slice(1), { encoding: "utf8" }).stdout, false);
    assert.deepEqual(got.map(x => [x.rel, x.status]).sort(), [["kín", "unread"], ["liên kết", "changed"], ["tab\tvà\nxuống dòng", "leftOnly"]].sort());
    for (const s of Object.values(D.DIR_STATES)) assert.ok(require("../lib/i18n.js").DICT[s], s);
    assert.deepEqual(D.copySteps(got.find(x => x.rel === "liên kết"), ["/a", "/b", ""]).map(x => [x.label, x.over]), [["A → B", true], ["B → A", true]]);
    assert.equal(D.onlyAt(got.find(x => x.status === "leftOnly"), ["/a", "/b", ""]), "/a/tab\tvà\nxuống dòng");
});

test("folders: broken output is a failure, not an empty comparison", () => {
    assert.equal(D.parseDirDiff("", false), null);
    assert.equal(D.parseDirDiff("{}", false), null);
    assert.deepEqual(D.parseDirDiff("[{},{}]", false), []);
});

test("lib: no array or object helpers that the QML engine does not have", () => {
    const dir = path.join(__dirname, "../lib"), bad = [];
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".js")))
        for (const m of fs.readFileSync(path.join(dir, f), "utf8").matchAll(/\.(flatMap|flat|findLast|findLastIndex|toSorted|toReversed|toSpliced|replaceAll|matchAll)\(|\b(Object\.(?:fromEntries|hasOwn|groupBy)|structuredClone)\(|(\\p\{[A-Z])/g)) bad.push(f + ": " + (m[1] || m[2] || m[3]));
    assert.deepEqual(bad, []);
});

test("merge3: a conflict holds every line of both sides, and clean merges match git", t => {
    const wide = D.merge3(["1", "2", "3", "4", "5"], ["a", "b", "c", "d", "5"], ["1", "X", "3", "4", "5"]);
    assert.deepEqual(D.renderMerge3(wide, { 0: "right" }), ["1", "X", "3", "4", "5"]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-merge-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    let seed = 7, clean = 0;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    const mutate = lines => lines.flatMap((l, i) => { const r = rnd(9); return r === 0 ? [] : r === 1 ? ["đổi" + rnd(3)] : r === 2 ? [l, "thêm" + rnd(3)] : [l]; });
    for (let n = 0; n < 1500; n++) {
        const base = Array.from({ length: rnd(14) }, (_, i) => "d" + (rnd(4) ? i : 0)), left = mutate(base), right = mutate(base);
        assert.deepEqual(D.renderMerge3(D.merge3(base, left, base)), left);
        assert.deepEqual(D.renderMerge3(D.merge3(base, base, right)), right);
        assert.deepEqual(D.renderMerge3(D.merge3(base, left, left)), left);
        const chunks = D.merge3(base, left, right), bad = chunks.filter(c => c.kind === "conflict");
        if (bad.length === 1 && chunks.length === 1) { assert.deepEqual(bad[0].left, left); assert.deepEqual(bad[0].right, right); }
        if (bad.length || n % 10) continue;
        const files = [left, base, right].map((x, i) => { const f = path.join(dir, String(i)); fs.writeFileSync(f, x.map(l => l + "\n").join("")); return f; });
        const git = spawnSync("git", ["merge-file", "-p", ...files], { encoding: "utf8" });
        if (git.status === 0) { clean++; assert.equal(D.renderMerge3(chunks).map(l => l + "\n").join(""), git.stdout, JSON.stringify([base, left, right])); }
    }
    assert.ok(clean > 10, String(clean));
});

test("hunks filters: ignoreSpace, ignoreBlank, ignorePattern keep original line indices", () => {
    const a = ["  hello   world  ", "", "const x = 1; // t=10", "end"];
    const b = ["hello world", "const x = 1; // t=99", "", "", "end"];
    assert.ok(D.hunks(a, b).length > 0);
    const hs = D.hunks(a, b, { ignoreSpace: true, ignoreBlank: true, ignorePattern: "//.*$" });
    assert.deepEqual(hs, []);
    const c = ["  hello   world  ", "", "changed", "end"];
    const hs2 = D.hunks(a, c, { ignoreSpace: true, ignoreBlank: true });
    assert.equal(hs2.length, 1);
    assert.equal(hs2[0].a, 2);
    assert.equal(hs2[0].b, 2);
    assert.equal(D.compileFilter("[invalid").re, null);
    assert.ok(D.compileFilter("[invalid").error.length > 0);
});

test("syncPoints: forces user-selected lines to align and splits diff around them", () => {
    const a = ["a0", "x", "a2", "a3"];
    const b = ["b0", "b1", "x", "b3"];
    const pts = D.addSyncPoint([], 2, 1);
    assert.deepEqual(pts, [[2, 1]]);
    const hs = D.hunks(a, b, { syncPoints: pts });
    assert.ok(hs.some(h => h.a === 2 && h.b === 1 && h.an === 1 && h.bn === 1));
    assert.deepEqual(D.addSyncPoint([[1, 2], [4, 5]], 3, 1), [[1, 2], [4, 5]]);
});

test("unifiedPatch: produces valid unified diff headers and hunks", () => {
    const a = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
    const b = ["1", "2", "THREE", "4", "5", "6", "7", "8", "NINE", "10"];
    assert.equal(D.unifiedPatch(a, a, "a.txt", "b.txt"), "");
    const p = D.unifiedPatch(a, b, "a.txt", "b.txt", 1);
    assert.ok(p.startsWith("--- a/a.txt\n+++ b/b.txt\n"));
    assert.ok(p.includes("@@ -2,3 +2,3 @@\n 2\n-3\n+THREE\n 4\n"));
    assert.ok(p.includes("@@ -8,3 +8,3 @@\n 8\n-9\n+NINE\n 10\n"));
});

test("kindAt3: marks middle pane conflicts when both left and right modify the same line", () => {
    const left = ["a", "L", "c", "d"];
    const mid = ["a", "M", "c", "d"];
    const right = ["a", "R", "c", "R2"];
    const hl = D.hunks(left, mid);
    const hr = D.hunks(mid, right);
    assert.equal(D.kindAt3(hl, hr, 0), "");
    assert.equal(D.kindAt3(hl, hr, 1), "conflict");
    assert.equal(D.kindAt3(hl, hr, 3), "changed");
});

test("dirDiff fast mode and exclude/name filtering", t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sell-dirfast-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const a = path.join(tmp, "a"), b = path.join(tmp, "b");
    fs.mkdirSync(a);
    fs.mkdirSync(b);
    const t0 = new Date(1700000000 * 1000);
    fs.writeFileSync(path.join(a, "same-meta.txt"), "AAAA");
    fs.writeFileSync(path.join(b, "same-meta.txt"), "BBBB");
    fs.utimesSync(path.join(a, "same-meta.txt"), t0, t0);
    fs.utimesSync(path.join(b, "same-meta.txt"), t0, t0);
    fs.writeFileSync(path.join(a, "skip.log"), "1");
    fs.writeFileSync(path.join(b, "skip.log"), "2");
    fs.writeFileSync(path.join(a, "app.qml"), "x");
    fs.writeFileSync(path.join(b, "app.qml"), "xy");

    const fastArgv = D.dirDiffArgv(a, b, "", { fast: true, exclude: "*.log" });
    const rFast = spawnSync(fastArgv[0], fastArgv.slice(1), { encoding: "utf8" });
    assert.equal(rFast.status, 0);
    const items = D.parseDirDiff(rFast.stdout, false);
    assert.equal(items.find(x => x.rel === "skip.log"), undefined);
    assert.equal(items.find(x => x.rel === "same-meta.txt").status, "same");
    assert.equal(items.find(x => x.rel === "app.qml").status, "changed");
    assert.equal(D.filterDirItems(items, "all", "*.qml").length, 1);
    assert.equal(D.filterDirItems(items, "diff", "meta").length, 0);
});

test("git stage, unstage, discard, commit argv builders work on a real git repo", t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sell-gitops-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const run = argv => spawnSync(argv[0], argv.slice(1), { encoding: "utf8" });
    assert.equal(run(["git", "init", tmp]).status, 0);
    assert.equal(run(["git", "-C", tmp, "config", "user.name", "Test"]).status, 0);
    assert.equal(run(["git", "-C", tmp, "config", "user.email", "test@example.com"]).status, 0);
    assert.equal(run(["git", "-C", tmp, "config", "commit.gpgsign", "false"]).status, 0);
    fs.writeFileSync(path.join(tmp, "f.txt"), "v1\n");
    assert.equal(run(D.gitStageArgv(tmp, "f.txt")).status, 0);
    assert.equal(run(D.gitCommitArgv(tmp, "init")).status, 0);

    fs.writeFileSync(path.join(tmp, "f.txt"), "v2\n");
    assert.equal(D.gitIsStaged(" M"), false);
    assert.equal(D.gitCanDiscard(" M"), true);
    assert.equal(run(D.gitStageArgv(tmp, "f.txt")).status, 0);
    assert.equal(D.gitIsStaged("M "), true);
    assert.equal(run(D.gitUnstageArgv(tmp, "f.txt")).status, 0);
    assert.equal(run(D.gitDiscardArgv(tmp, "f.txt", "modified")).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, "f.txt"), "utf8"), "v1\n");

    assert.equal(D.gitStageArgv(tmp, "../bad"), null);
    assert.equal(D.gitCommitArgv(tmp, "   "), null);
    assert.deepEqual(D.gitDiscardArgv(tmp, "new.txt", "untracked"), ["gio", "trash", "--", tmp + "/new.txt"]);
});

test("parseCliMode and diff.sh help/validation", () => {
    assert.deepEqual(D.parseCliMode("diff", ["/a", "/b"], ""), { mode: "diff", paths: ["/a", "/b"], out: "" });
    assert.deepEqual(D.parseCliMode("merge", ["/base", "/loc", "/rem"], "/out"), { mode: "merge", paths: ["/base", "/loc", "/rem"], out: "/out" });
    assert.equal(D.parseCliMode("diff", ["/only-one"], ""), null);
    const sh = path.join(__dirname, "../scripts/diff.sh");
    const r = spawnSync("bash", [sh, "--help"], { encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.ok(r.stdout.includes("difftool.sell.cmd"));
    assert.ok(r.stdout.includes("mergetool.sell.cmd"));
});

test("unifiedPatch: patch(1) turns one file into the other, whatever the file ends", t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-patch-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    let seed = 11;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    const texts = [["a\nb\n", "a\nc\n"], ["a\nb", "a\nc\n"], ["a\nb\n", "a\nb"], ["", "x\n"], ["x\n", ""], ["\n", "\n\n"]];
    for (let i = 0; i < 40; i++) {
        const one = Array.from({ length: 1 + rnd(30) }, (_, k) => "d" + (rnd(3) ? k : 0));
        const two = one.reduce((l, x) => { const r = rnd(8); return l.concat(r === 0 ? [] : r === 1 ? [x, "thêm"] : r === 2 ? ["đổi"] : [x]); }, []);
        texts.push([one.join("\n") + (rnd(2) ? "\n" : ""), two.join("\n") + (rnd(2) ? "\n" : "")]);
    }
    for (const [from, to] of texts) {
        if (from === to) continue;
        const at = path.join(dir, "f.txt");
        fs.writeFileSync(at, from);
        const p = D.unifiedPatch(from.split("\n"), to.split("\n"), "f.txt", "f.txt", 3);
        const r = spawnSync("git", ["apply", "--unidiff-zero", "-"], { cwd: dir, input: p, encoding: "utf8" });
        assert.equal(r.status, 0, JSON.stringify([from, to, r.stderr, p]));
        assert.equal(fs.existsSync(at) ? fs.readFileSync(at, "utf8") : "", to, p);
    }
});

test("git: a name that looks like a pattern only touches that file, and unstaging works before the first commit", t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-spec-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const run = argv => spawnSync(argv[0], argv.slice(1), { cwd: dir, encoding: "utf8" });
    run(["git", "init", "-q", "."]);
    fs.writeFileSync(path.join(dir, "*.txt"), "sao");
    fs.writeFileSync(path.join(dir, "khac.txt"), "khác");
    assert.equal(run(D.gitStageArgv(dir, "*.txt")).status, 0);
    assert.equal(run(["git", "ls-files"]).stdout, "*.txt\n");
    assert.equal(run(D.gitUnstageArgv(dir, "*.txt")).status, 0);
    assert.equal(run(["git", "ls-files"]).stdout, "");
});

test("git: a conflicted file is offered for staging, which marks it solved", () => {
    for (const code of ["UU", "AA", "DD", "AU", "UD"]) assert.equal(D.gitIsStaged(code), false, code);
    for (const code of ["M ", "A ", "MM", "R "]) assert.equal(D.gitIsStaged(code), true, code);
});

test("inlineDiff: whole Vietnamese and Chinese words are marked, not single letters", () => {
    const words = (a, b) => D.inlineDiff(a, b).a.filter(x => x.changed).map(x => x.text);
    assert.deepEqual(words("xin chào các bạn", "xin chào mọi bạn"), ["các"]);
    assert.deepEqual(words("giá (cũ) 10", "giá (mới) 10"), ["cũ"]);
    assert.deepEqual(D.inlineDiff("a中文b", "a中文b").a, [{ text: "a中文b", changed: false }]);
});
