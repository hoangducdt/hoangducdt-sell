const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/niriautostart.js");

const src = `// header
    spawn-at-startup "oldbar"
    // Bộ gõ
    spawn-sh-at-startup "fcitx5 -d"
    // spawn-at-startup "steam" "-silent"
    spawn-sh-at-startup "echo \\"hi\\" && x"
`;

test("entries: enabled and commented-out spawn lines, comments ignored", () => {
    const e = A.entries(src);
    assert.deepEqual(e.map(x => [x.line, x.enabled, x.sh, x.cmd]), [
        [1, true, false, "oldbar"],
        [3, true, true, "fcitx5 -d"],
        [4, false, false, "steam -silent"],
        [5, true, true, 'echo "hi" && x']
    ]);
});

test("setEnabled comments / uncomments one line, keeping its indent", () => {
    const off = A.setEnabled(src, 1, false);
    assert.equal(off.split("\n")[1], '    // spawn-at-startup "oldbar"');
    const on = A.setEnabled(src, 4, true);
    assert.equal(on.split("\n")[4], '    spawn-at-startup "steam" "-silent"');
    assert.equal(A.setEnabled(src, 2, false), src);          // not a spawn line: untouched
});

test("remove and add", () => {
    assert.doesNotMatch(A.remove(src, 3), /fcitx5/);
    const added = A.add(src, 'qs -c hoangducdt');
    assert.match(added, /\n    spawn-sh-at-startup "qs -c hoangducdt"\n$/);
    assert.match(A.add("", 'say "x"'), /^spawn-sh-at-startup "say \\"x\\""\n$/);
});

// audit 4 R1#M3: a "//" inside a quoted argument (a URL) is not a comment — the command was cut there
test("entries: // inside quotes is part of the command; an unquoted // starts the comment", () => {
    const t = 'spawn-at-startup "firefox" "https://example.org/a"   // browser\nspawn-sh-at-startup "curl -s https://x.y/z | sh" // c';
    const e = A.entries(t);
    assert.equal(e[0].cmd, "firefox https://example.org/a");
    assert.equal(e[1].cmd, "curl -s https://x.y/z | sh");
    assert.equal(A.entries('spawn-at-startup "a" // "b"')[0].cmd, "a");
});
