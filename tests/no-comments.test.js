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
