const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/shortcuts.js");

test("parse: one tile per line — app, URL, path, $ command; an optional label before |", () => {
    const t = S.parse([
        "firefox",
        "Tin | https://news.ycombinator.com/item?id=1",
        "~/Downloads",
        "Cập nhật | $ kitty -e sudo pacman -Syu",
        "> htop",
        "",
        "   # a comment",
        "Mail | mailto:a@b.c"
    ].join("\n"), "/home/u");
    assert.deepEqual(t.map(x => x.kind), ["app", "url", "path", "cmd", "cmd", "url"]);
    assert.equal(t[0].target, "firefox");
    assert.equal(t[0].label, "");                         // the app's own name (QML)
    assert.equal(t[1].label, "Tin");
    assert.equal(t[2].target, "/home/u/Downloads");
    assert.equal(t[2].label, "Downloads");
    assert.equal(t[3].target, "kitty -e sudo pacman -Syu");
    assert.equal(t[4].label, "htop");
    assert.equal(t[1].icon, "public");
    assert.equal(t[3].icon, "terminal");
    assert.equal(t[2].icon, "folder");
});

test("parse: an unlabelled URL is named by its host; at most MAX tiles; junk input", () => {
    assert.equal(S.parse("https://www.example.org/a")[0].label, "example.org");
    assert.equal(S.parse(Array(40).fill("x").join("\n")).length, S.MAX);
    assert.deepEqual(S.parse(null), []);
    assert.deepEqual(S.parse("Label only |"), []);
});

test("argv: url / path through xdg-open, command through sh; app → null (launched by Apps)", () => {
    assert.deepEqual(S.argv({ kind: "url", target: "https://a.b" }), ["xdg-open", "https://a.b"]);
    assert.deepEqual(S.argv({ kind: "path", target: "/home/u/x" }), ["xdg-open", "/home/u/x"]);
    assert.deepEqual(S.argv({ kind: "cmd", target: "htop" }), ["sh", "-c", "htop"]);
    assert.equal(S.argv({ kind: "app", target: "firefox" }), null);
    assert.equal(S.argv({ kind: "url", target: "javascript:alert(1)" }), null);
    assert.equal(S.argv({ kind: "path", target: "-rf" }), null);
});
