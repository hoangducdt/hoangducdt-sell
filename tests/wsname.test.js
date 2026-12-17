// 6.58: renaming a workspace from the bar (niri set-workspace-name / unset-workspace-name).
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/wsname.js");

test("clean: trimmed, no control characters, at most 32 characters", () => {
    assert.equal(W.clean("  web \n"), "web");
    assert.equal(W.clean("a\u0007b\tc"), "abc");
    assert.equal(W.clean("x".repeat(40)).length, 32);
    assert.equal(W.clean(null), "");
});

test("check: another workspace already has that name (niri names are unique, any case)", () => {
    const all = [{ id: 1, name: "web" }, { id: 2, name: null }, { id: 3, name: "Chat" }];
    assert.equal(W.check(all, 2, "WEB"), "taken");
    assert.equal(W.check(all, 1, "web"), "");          // its own name
    assert.equal(W.check(all, 2, "code"), "");
    assert.equal(W.check(all, 2, ""), "");
    assert.equal(W.check(all, 2, "5"), "number");      // a bare number reads as an index in niri's references
});

test("argv: focus that screen, then name / unname its workspace at idx", () => {
    assert.deepEqual(W.argv("DP-1", 3, "web"), ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action set-workspace-name --workspace "$2" -- "$3"', "sh", "DP-1", "3", "web"]);
    assert.deepEqual(W.argv("DP-1", 3, ""), ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action unset-workspace-name "$2"', "sh", "DP-1", "3"]);
});
