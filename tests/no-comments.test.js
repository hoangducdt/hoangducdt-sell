"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const C = require("../scripts/comments.js");

const root = path.join(__dirname, "..");
const found = (src, lang, file) => C.comments(src, lang, file).map(([b, e]) => src.slice(b, e));

test("no comment in the code (AGENTS.md C.7): put the reason in the docs, the commit or a test's name", () => {
    const bad = [];
    for (const f of C.sources(root)) {
        const src = fs.readFileSync(path.join(root, f), "utf8"), lang = C.langOf(f, src.slice(0, 80));
        if (lang) for (const [b] of C.comments(src, lang, f)) bad.push(`${f}:${src.slice(0, b).split("\n").length}`);
    }
    assert.deepEqual(bad, [], "node scripts/comments.js lists them, --fix removes them");
});

test("comments: found in each language, never inside a string, a regex, a template or a heredoc", () => {
    assert.deepEqual(found('let a = "// no", b = /\\/\\/[/*]/, c = `/* ${x /* yes */} //`; // end\n', "js"), ["/* yes */", "// end"]);
    assert.deepEqual(found("a := `// no`\nb := '\"' // yes\n", "go"), ["// yes"]);
    assert.deepEqual(found('a="#no" # yes\necho ${a#x} $# b#c\ncat <<\'E\'\n# no\nE\n[[ $a =~ ^(#|$) ]]\nx=$(case a in a) echo 1 ;; esac # in\n)\n', "sh"), ["# yes", "# in"]);
    assert.deepEqual(found('def f():\n    """doc"""\n    return "# no"  # yes\n', "py"), ['"""doc"""', "# yes"]);
    assert.deepEqual(found("a: 'x # no' # yes\nb: c#no\n", "yml"), ["# yes"]);
    assert.deepEqual(found("<a><!-- yes --></a>", "xml"), ["<!-- yes -->"]);
});

test("comments: what a tool reads stays", () => {
    assert.deepEqual(found("#!/bin/sh\n# shellcheck disable=SC2016\n", "sh"), []);
    assert.deepEqual(found("//@ pragma Env A=1\n//@ if hasVersion(0, 4)\n//@ endif\n// eslint-disable-next-line no-empty\n", "js"), []);
    assert.deepEqual(found("//go:build linux\n", "go"), []);
    assert.deepEqual(found("- uses: a/b@123 # v7.0.1\n", "yml"), []);
    assert.deepEqual(found("# title: A\n# label[en]: K | B\n", "sh", "modules/10-a.sh"), []);
    assert.deepEqual(found("# title: A\n", "sh", "lib/a.sh"), ["# title: A"]);
    assert.deepEqual(found("# title: A\nx\n# default: y\n", "sh", "modules/10-a.sh"), ["# default: y"]);
});

test("comments: a TODO, and the only thing inside an empty catch block, stay", () => {
    assert.deepEqual(found("// TODO: cache it\nf(); /* TODO later */\n", "js"), []);
    assert.deepEqual(found("# TODO retry\nx=1\n", "sh"), []);
    assert.deepEqual(found("// TODO x\n", "go"), []);
    assert.deepEqual(found("// todo-ish\n// not a TODO\n", "js"), ["// todo-ish", "// not a TODO"]);
    assert.deepEqual(found("try { f(); } catch {\n    // gone: nothing to undo\n}\n", "js"), []);
    assert.deepEqual(found("try { f() } catch (e) { /* a */ // b\n}\n", "js"), []);
    assert.deepEqual(found("try { f(); } catch (e) {\n    // why\n    g(e);\n}\n", "js"), ["// why"]);
    assert.deepEqual(found("if (a) {\n    // empty\n}\n", "js"), ["// empty"]);
});

test("strip: whole lines go, code before and after a comment stays", () => {
    assert.equal(C.strip("a();\n\n// x\n\nb(); // y\nc(/* z */ 1);\n", "js"), "a();\n\nb();\nc(1);\n");
});

test("comments: the scan reaches every kind of file in the repo", () => {
    const all = C.sources(root);
    for (const [f, lang] of [["scripts/comments.js", "js"], ["scripts/install.sh", "sh"], [".github/workflows/ci.yml", "yml"], ["scripts/pad-read.py", "py"], ["shell.qml", "js"]]) {
        assert.ok(all.includes(f), f);
        assert.equal(C.langOf(f, ""), lang, f);
    }
    assert.equal(C.langOf(".githooks/pre-commit", "#!/bin/sh\n"), "sh");
    assert.deepEqual(found("a { b: url(x); /* yes */ }\n", "css"), ["/* yes */"]);
    assert.deepEqual(found('a = "# no" # yes\n', "toml"), ["# yes"]);
    assert.deepEqual(found("cat <<-E\n\t# no\n\tE\n# yes\n", "sh"), ["# yes"]);
    assert.deepEqual(found("<style>a { /* yes */ }</style><script>f(); // in\n</script><script type=\"application/json\">{\"a\": \"// no\"}</script>", "xml"), ["/* yes */", "// in"]);
});

test("comments: a shell file with CR, a BOM or an unusual space ends", () => {
    for (const x of ["\r", "\u00a0", "\u3000", "\ufeff", "\u2003", "\v", "\f"])
        assert.deepEqual(C.comments(`${x}echo a${x}\n# x\n`, "sh").length, 1, JSON.stringify(x));
});

test("comments: YAML block scalars and quoted text are data, a run: script is shell", () => {
    assert.deepEqual(found("a: |\n  # no\n  b\n\n  # no\nc: 1 # yes\n", "yml"), ["# yes"]);
    assert.deepEqual(found("- value: >-\n    # no\n  k: v # yes\n", "yml"), ["# yes"]);
    assert.deepEqual(found("- |\n  # no\n- b # yes\n", "yml"), ["# yes"]);
    assert.deepEqual(found("a: \"x\n  # no\n  y\" # yes\nb: 'it''s # no'\nc: don't # yes\nd: a 'b # yes\n", "yml"), ["# yes", "# yes", "# yes"]);
    assert.deepEqual(found("  - run: |\n      cat > n.md <<EOF\n      ## no\n      EOF\n      # yes\n      f \"# no\"\n    env: x # end\n", "yml"), ["# yes", "# end"]);
});

test("comments: a fish string spans lines and escapes its quote", () => {
    assert.deepEqual(found("set a 'it\\'s # no\n# no' # yes\necho a'b # no' \\' # yes\n", "fish"), ["# yes", "# yes"]);
});

test("strip: never breaks the code around a comment", () => {
    const same = (src, lang) => assert.equal(C.strip(src, lang), src);
    assert.equal(C.strip('class E(Exception):\n    """doc"""\n\n\nx = 1\n', "py"), "class E(Exception):\n    pass\n\n\nx = 1\n");
    same('class E(Exception): """doc"""\n', "py");
    assert.equal(C.strip('def f():\n    """doc"""\n    return 1\n', "py"), "def f():\n    return 1\n");
    same("x = \\\n    'abc'\n", "py");
    same("a = f'{d['#k']}' + f'{x:#>10}' + f'{{#' + f\"{y:'>5} #\"\n", "py");
    same('if (x) /"/.test(y); f("s // t");\n', "js");
    same("while (x) /[/*]'/.test(y);\nf();\n", "js");
    same('if (a) { b(); }\n/"/.test(y); f("s // t");\n', "js");
    assert.equal(C.strip("x = (a) / 2; // y\n", "js"), "x = (a) / 2;\n");
    assert.equal(C.strip("function f() { return /*\n*/ x; }\n", "js"), "function f() { return\nx; }\n");
    same(".a/**/.b { c: d }\n", "css");
    assert.equal(C.strip(".a { b: c /* d */; }\n", "css"), ".a { b: c; }\n");
    same('a = """x \\""" # no"""\n', "toml");
    assert.equal(C.strip("foo \\\n  # c\nbar\n", "sh"), "foo \\\n\nbar\n");
    assert.equal(C.strip("<p>a<!-- x -->b</p>\n", "xml"), "<p>ab</p>\n");
});

test("comments.js --fix leaves an untracked file alone unless it is named", () => {
    const os = require("node:os"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "nc-"));
    try {
        fs.mkdirSync(path.join(d, "scripts"));
        fs.copyFileSync(path.join(root, "scripts/comments.js"), path.join(d, "scripts/comments.js"));
        fs.writeFileSync(path.join(d, "a.sh"), "# a\nx=1\n");
        fs.writeFileSync(path.join(d, "mine.sh"), "# mine\nx=1\n");
        const run = (cmd, ...a) => spawnSync(cmd, a, { cwd: d, encoding: "utf8" });
        run("git", "init", "-q");
        run("git", "add", "a.sh", "scripts");
        assert.equal(run("node", "scripts/comments.js", "--fix").status, 0);
        assert.equal(fs.readFileSync(path.join(d, "a.sh"), "utf8"), "x=1\n");
        assert.equal(fs.readFileSync(path.join(d, "mine.sh"), "utf8"), "# mine\nx=1\n");
        run("node", "scripts/comments.js", "--fix", "mine.sh");
        assert.equal(fs.readFileSync(path.join(d, "mine.sh"), "utf8"), "x=1\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
