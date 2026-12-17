const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/scriptprov.js");
const L = require("../lib/launcher.js");

const BUILT = L.builtinPrefixes();

test("problem() says why an entry can't be used", () => {
    const ok = { prefix: "$", label: "Notes", command: "ls" };
    assert.equal(S.problem(ok, [ok], BUILT), "");
    assert.equal(S.problem({ prefix: "", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: "ab", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: "a", command: "ls" }, [], BUILT), "prefix");     // letters / digits: the app search
    assert.equal(S.problem({ prefix: "5", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: " ", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: "中", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: "😀", command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: 5, command: "ls" }, [], BUILT), "prefix");
    assert.equal(S.problem({ prefix: "/", command: "ls" }, [], BUILT), "builtin");
    assert.equal(S.problem({ prefix: ">", command: "ls" }, [], BUILT), "builtin");
    assert.equal(S.problem({ prefix: "$", command: "  " }, [], BUILT), "command");
    const a = { prefix: "$", command: "ls" }, b = { prefix: "$", command: "pwd" };
    assert.equal(S.problem(a, [a, b], BUILT), "");
    assert.equal(S.problem(b, [a, b], BUILT), "duplicate");                            // the first one wins
    assert.equal(S.problem(null, [], BUILT), "command");
});

test("normalise keeps the usable entries with their mode, defaults filled", () => {
    const l = S.normalise([{ prefix: "$", command: "ls", label: "  " }, { prefix: ">", command: "x" }, "junk",
                           { prefix: "^", command: "y", label: "Y", icon: "bolt", run: "xdg-open \"$1\"" }], BUILT);
    assert.deepEqual(l, [
        { prefix: "$", mode: "script:$", label: "ls", icon: "extension", command: "ls", run: "" },
        { prefix: "^", mode: "script:^", label: "Y", icon: "bolt", command: "y", run: "xdg-open \"$1\"" }]);
    assert.deepEqual(S.normalise("x", BUILT), []);
    const many = Array.from({ length: 40 }, (_, i) => ({ prefix: "!$^|,.-_'\"<[]{}()`\\".charAt(i % 18) || "$", command: "ls" }));
    assert.ok(S.normalise(many, BUILT).length <= S.MAX);
    // no label: the command, shortened
    assert.equal(S.normalise([{ prefix: "$", command: "  grep   -r \n x " + "y".repeat(60) }], BUILT)[0].label.length, 40);
    assert.equal(S.normalise([{ prefix: "$", command: "grep   -r x" }], BUILT)[0].label, "grep -r x");
    // icon names only (a path or markup is not a Material icon)
    assert.equal(S.normalise([{ prefix: "$", command: "ls", icon: "../x" }], BUILT)[0].icon, "extension");
});

test("argv passes the term as $1, never inside the command text", () => {
    assert.deepEqual(S.argv("grep -r -- \"$1\" ~/notes", "a'; rm -rf ~"), ["sh", "-c", "grep -r -- \"$1\" ~/notes", "sh", "a'; rm -rf ~"]);
    assert.deepEqual(S.runArgv({ run: "xdg-open \"$1\"" }, "/tmp/x y"), ["sh", "-c", "xdg-open \"$1\"", "sh", "/tmp/x y"]);
    assert.deepEqual(S.runArgv({ run: "" }, "text"), ["wl-copy", "--", "text"]);
    assert.deepEqual(S.runArgv({}, "-n"), ["wl-copy", "--", "-n"]);
});

test("parse turns output lines into rows: title, subtitle, value, icon (tab-separated)", () => {
    const rows = S.parse("one\ntwo\tsecond line\nthree\tsub\t/path/3\tfolder\n\n\t\tno title\n", 50);
    assert.deepEqual(rows, [
        { title: "one", subtitle: "", value: "one", icon: "" },
        { title: "two", subtitle: "second line", value: "two", icon: "" },
        { title: "three", subtitle: "sub", value: "/path/3", icon: "folder" }]);
    assert.equal(S.parse(Array.from({ length: 80 }, (_, i) => "r" + i).join("\n"), 50).length, 50);
    assert.deepEqual(S.parse("", 50), []);
    assert.deepEqual(S.parse("a\r\nb\r\n", 50).map(r => r.title), ["a", "b"]);
    assert.equal(S.parse("x\tsub\tv\t../bad", 50)[0].icon, "");
    assert.equal(S.parse("x".repeat(500), 50)[0].title.length, S.MAX_TEXT);
});

test("launcher: a script provider's prefix is parsed, listed in \"/\", turned off and reordered like the others", () => {
    const extra = S.normalise([{ prefix: "$", command: "ls" }], BUILT);
    assert.deepEqual(L.parsePrefix("$ notes", [], extra), { mode: "script:$", term: "notes" });
    assert.deepEqual(L.parsePrefix("$ notes", ["script:$"], extra), { mode: "apps", term: "$ notes" });
    assert.deepEqual(L.parsePrefix(">x", [], extra), { mode: "commands", term: "x" });
    const list = L.providerList(["script:$"], [], extra);
    assert.equal(list[0].mode, "script:$");
    assert.equal(list.length, L.PROVIDERS.length);   // (6.111: "$" yields the built-in "run" mode)
    assert.ok(!list.some(p => p.mode === "run"));
    assert.equal(L.providerList([], [], extra).pop().mode, "script:$");
    assert.deepEqual(L.moveProvider([], "script:$", -1, extra).slice(-2), ["script:$", L.PROVIDERS.filter(p => !p.yields).pop().mode]);
    assert.deepEqual(L.toggleProvider([], "script:$", extra), ["script:$"]);
    assert.deepEqual(L.toggleProvider([], "script:$"), []);   // not configured: unknown
});

test("script providers never travel in a preset (lib/presets.js PRIVATE)", () => {
    const P = require("../lib/presets.js");
    assert.ok(P.PRIVATE.some(p => p.join(".") === "launcher.scriptProviders"));
});
