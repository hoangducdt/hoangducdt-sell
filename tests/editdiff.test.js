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
    assert.deepEqual(got.map(x => [x.rel, x.status]).sort(), [["kín", process.getuid() === 0 ? "changed" : "unread"], ["liên kết", "changed"], ["tab\tvà\nxuống dòng", "leftOnly"]].sort());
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

test("changedSpans: a changed line marks only the words that differ, in the full panes on both sides", () => {
    const a = ["giữ nguyên", "let total = price * qty;", "xoá dòng này", "cuối"];
    const b = ["giữ nguyên", "let total = price * count;", "cuối"];
    const list = D.hunks(a, b);
    const left = D.changedSpans(list, "a", 1, a, b), right = D.changedSpans(list, "b", 1, a, b);
    assert.deepEqual(left.map(s => a[1].slice(s.a, s.b)), ["qty"]);
    assert.deepEqual(right.map(s => b[1].slice(s.a, s.b)), ["count"]);
    assert.deepEqual(D.changedSpans(list, "a", 0, a, b), []);
    assert.deepEqual(D.changedSpans(list, "a", 2, a, b), []);
    assert.deepEqual(D.changedSpans([], "a", 1, a, b), []);
    const long = ["x".repeat(5000)], other = ["y".repeat(5000)];
    assert.deepEqual(D.changedSpans(D.hunks(long, other), "a", 0, long, other), []);
    const t1 = ["\tif (a) {"], t2 = ["\tif (b) {"];
    assert.deepEqual(D.changedSpans(D.hunks(t1, t2), "b", 0, t1, t2).map(s => t2[0].slice(s.a, s.b)), ["b"]);
});

test("compareSteps: a file in three folders opens three panes, a file in two of them compares that pair", () => {
    const dirs = ["/a", "/b", "/c"];
    assert.deepEqual(D.compareSteps({ rel: "x.txt", inA: true, inB: true, inC: true }, dirs), [{ pair: "", paths: ["/a/x.txt", "/b/x.txt", "/c/x.txt"] }]);
    assert.deepEqual(D.compareSteps({ rel: "d/y", inA: true, inB: false, inC: true }, dirs), [{ pair: "A ↔ C", paths: ["/a/d/y", "/c/d/y"] }]);
    assert.deepEqual(D.compareSteps({ rel: "z", inA: false, inB: true, inC: true }, dirs), [{ pair: "B ↔ C", paths: ["/b/z", "/c/z"] }]);
    assert.deepEqual(D.compareSteps({ rel: "z", inA: true, inB: false, inC: false }, dirs), []);
    assert.deepEqual(D.compareSteps({ rel: "w", inA: true, inB: true, inC: false }, ["/a", "/b", ""]), [{ pair: "", paths: ["/a/w", "/b/w"] }]);
    assert.deepEqual(D.compareSteps({ rel: "w", inA: true, inB: true, inC: false }, dirs), [{ pair: "A ↔ B", paths: ["/a/w", "/b/w"] }]);
});

test("merge3 conflicts: each one is listed with where it starts, and the result can be written once every one has a choice", () => {
    const base = ["a", "b", "c", "d"], left = ["a", "B1", "c", "d", "e"], right = ["a", "B2", "c", "d"];
    const chunks = D.merge3(base, left, right);
    const list = D.mergeConflicts(chunks);
    assert.equal(list.length, 1);
    assert.deepEqual(list[0], { index: 0, line: 1, left: ["B1"], right: ["B2"], base: ["b"] });
    assert.equal(D.mergeOpen(chunks, {}), 1);
    assert.equal(D.mergeOpen(chunks, { 0: "right" }), 0);
    assert.deepEqual(D.renderMerge3(chunks, { 0: "right" }), ["a", "B2", "c", "d", "e"]);
    assert.equal(D.mergeOpen(D.merge3(base, base, base), {}), 0);
    assert.deepEqual(D.mergeConflicts([]), []);
});

test("sync points in three panes: one line from each pane, the newest wins over older ones it crosses, split into pairs", () => {
    let pts = D.addSyncPoint3([], 10, 12, 15);
    pts = D.addSyncPoint3(pts, 2, 3, 4);
    assert.deepEqual(pts, [[2, 3, 4], [10, 12, 15]]);
    assert.deepEqual(D.addSyncPoint3(pts, 5, 20, 6), [[2, 3, 4], [5, 20, 6]]);
    assert.deepEqual(D.addSyncPoint3(pts, 10, 13, 16), [[2, 3, 4], [10, 13, 16]]);
    assert.deepEqual(D.splitSync3(pts), { left: [[2, 3], [10, 12]], right: [[3, 4], [12, 15]] });
    assert.deepEqual(D.splitSync3([]), { left: [], right: [] });
    const a = ["x", "1", "2", "y"], m = ["1", "2", "x", "y"];
    const plain = D.hunks(a, m), pinned = D.hunks(a, m, { syncPoints: D.splitSync3(D.addSyncPoint3([], 0, 2, 0)).left });
    assert.notDeepEqual(plain, pinned);
});

test("other VCS: Mercurial, Subversion and Breezy status are read like Git's", () => {
    const hg = D.parseVcsStatus("#kind\nhg\n#root\n/r\n#status\nM a b.txt\0A new.txt\0R gone.txt\0! lost.txt\0? junk.txt\0");
    assert.equal(hg.kind, "hg");
    assert.equal(hg.root, "/r");
    assert.deepEqual(hg.files.map(f => [f.path, f.status]), [["a b.txt", "modified"], ["new.txt", "added"], ["gone.txt", "deleted"], ["lost.txt", "deleted"], ["junk.txt", "untracked"]]);
    const svn = D.parseVcsStatus("#kind\nsvn\n#root\n/w\n#status\nM       src/a.c\nA  +    b.c\nC       c.c\n?       d d.c\nD       e.c\n!       f.c\n        > local edit, incoming delete\n");
    assert.deepEqual(svn.files.map(f => [f.path, f.status]), [["src/a.c", "modified"], ["b.c", "added"], ["c.c", "conflict"], ["d d.c", "untracked"], ["e.c", "deleted"], ["f.c", "deleted"]]);
    const bzr = D.parseVcsStatus("#kind\nbzr\n#root\n/b\n#status\n M  a.txt\n+N  b.txt\n-D  c.txt\n?   d.txt\nC   e.txt\nR   old.txt => new.txt\n");
    assert.deepEqual(bzr.files.map(f => [f.path, f.status, f.origPath]), [["a.txt", "modified", ""], ["b.txt", "added", ""], ["c.txt", "deleted", ""], ["d.txt", "untracked", ""], ["e.txt", "conflict", ""], ["new.txt", "renamed", "old.txt"]]);
    const git = D.parseVcsStatus("#kind\ngit\n#root\n/g\n#status\n M x.js\x1e?? y.js\x1e");
    assert.deepEqual([git.kind, git.root, git.files.map(f => f.status)], ["git", "/g", ["modified", "untracked"]]);
    assert.deepEqual(D.parseVcsStatus(""), { kind: "", root: "", files: [] });
});

test("other VCS: each kind gets its own command to show the base, add, discard and commit, never through a shell pattern", () => {
    assert.deepEqual(D.vcsShowArgv("hg", "/r", "a*.txt").slice(-6), ["hg", "cat", "-r", ".", "--", "path:a*.txt"]);
    assert.deepEqual(D.vcsShowArgv("svn", "/w", "x@y.c").slice(-6), ["svn", "cat", "-r", "BASE", "--", "x@y.c@"]);
    assert.deepEqual(D.vcsShowArgv("bzr", "/b", "a.txt").slice(-4), ["{bzr}", "cat", "--", "a.txt"]);
    assert.deepEqual(D.vcsShowArgv("git", "/g", "a.txt"), D.gitShowArgv("/g", "a.txt"));
    assert.equal(D.vcsShowArgv("hg", "/r", "../x"), null);
    assert.deepEqual(D.vcsDiscardArgv("hg", "/r", "a.txt", "modified").slice(-5), ["hg", "revert", "--no-backup", "--", "path:a.txt"]);
    assert.deepEqual(D.vcsDiscardArgv("svn", "/w", "a.txt", "modified").slice(-4), ["svn", "revert", "--", "a.txt@"]);
    assert.deepEqual(D.vcsDiscardArgv("bzr", "/b", "a.txt", "deleted").slice(-5), ["{bzr}", "revert", "--no-backup", "--", "a.txt"]);
    assert.deepEqual(D.vcsDiscardArgv("svn", "/w", "a.txt", "untracked"), ["gio", "trash", "--", "/w/a.txt"]);
    assert.deepEqual(D.vcsAddArgv("hg", "/r", "n.txt").slice(-4), ["hg", "add", "--", "path:n.txt"]);
    assert.deepEqual(D.vcsAddArgv("svn", "/w", "n.txt").slice(-4), ["svn", "add", "--", "n.txt@"]);
    assert.deepEqual(D.vcsAddArgv("bzr", "/b", "n.txt").slice(-4), ["{bzr}", "add", "--", "n.txt"]);
    assert.deepEqual(D.vcsCommitArgv("hg", "/r", " sửa ").slice(-4), ["hg", "commit", "-m", "sửa"]);
    assert.deepEqual(D.vcsCommitArgv("svn", "/w", "m").slice(-4), ["svn", "commit", "-m", "m"]);
    assert.equal(D.vcsCommitArgv("bzr", "/b", "  "), null);
    assert.deepEqual(D.vcsCommitArgv("git", "/g", "m"), D.gitCommitArgv("/g", "m"));
    const run = D.vcsShowArgv("bzr", "/b", "a.txt");
    assert.equal(run[0], "sh");
    assert.equal(run[4], "/b");
    assert.ok(/brz/.test(run[2]) && /bzr/.test(run[2]));
    assert.match(D.vcsStatusArgv("/x/y")[2], /hg root[\s\S]*svn info[\s\S]*brz/);
    assert.equal(D.vcsStatusArgv("rel"), null);
});

test("Subversion is asked in a UTF-8 locale, or it refuses names with accents", () => {
    const script = D.vcsStatusArgv("/kho")[2];
    assert.equal((script.match(/LC_ALL=C\.UTF-8 svn/g) || []).length, 2);
    assert.ok(!/LC_ALL=C svn/.test(script));
});

test("choosing the base of a conflict works with the lists QML hands over, which are not true arrays", () => {
    const fromQml = l => Object.assign(Object.create({}), l, { length: l.length });
    const c = { start: 1, end: 5, left: fromQml(["ours"]), base: fromQml(["old", "older"]), right: fromQml(["theirs"]) }, lines = ["top", "a", "b", "c", "d", "e", "bot"];
    assert.deepEqual(D.resolveConflict(lines, c, "base"), ["top", "old", "older", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, c, "left"), ["top", "ours", "bot"]);
    assert.deepEqual(D.resolveConflict(lines, c, "both"), ["top", "ours", "theirs", "bot"]);
    assert.ok(D.hasBase(c) && !D.hasBase({ base: null }) && !D.hasBase({}) && D.hasBase({ base: fromQml([]) }));
    assert.match(require("fs").readFileSync(require("path").join(__dirname, "../modules/apps/edit/DiffTools.qml"), "utf8"), /visible: D\.hasBase\(clashRow\.modelData\)/);
});
