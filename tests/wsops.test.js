// 6.60.1: on the bar's workspaces — drag a workspace to another place, close / kill its windows.
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/wsops.js");

test("moveArgv: focus that screen, move the workspace at idx `from` to idx `to`; same place → nothing", () => {
    assert.deepEqual(O.moveArgv("DP-1", 1, 3), ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action move-workspace-to-index --reference "$2" "$3"', "sh", "DP-1", "1", "3"]);
    assert.equal(O.moveArgv("DP-1", 2, 2), null);
    assert.equal(O.moveArgv("DP-1", 0, 2), null);
    assert.equal(O.moveArgv("", 1, 2), null);
});

test("closeArgv: niri close-window for each window id", () => {
    assert.deepEqual(O.closeArgv([{ id: 7 }, { id: 9 }]), ["sh", "-c", 'for i; do niri msg action close-window --id "$i"; done', "sh", "7", "9"]);
    assert.equal(O.closeArgv([]), null);
});

test("killArgv: SIGKILL to each window's process once, never pid ≤ 1 or the shell's own", () => {
    assert.deepEqual(O.killArgv([{ pid: 50 }, { pid: 50 }, { pid: 61 }, { pid: 1 }, { pid: null }, { pid: 999 }], 999), ["kill", "-KILL", "50", "61"]);
    assert.equal(O.killArgv([{ pid: 1 }], 999), null);
});

test("colIndex & moveColArgv: tiled window column index and move command", () => {
    assert.equal(O.colIndex({ layout: { pos_in_scrolling_layout: [3, 1] }, is_floating: false }), 3);
    assert.equal(O.colIndex({ layout: { pos_in_scrolling_layout: [2, 1] }, is_floating: true }), 0);
    assert.equal(O.colIndex({}), 0);
    assert.deepEqual(O.moveColArgv(42, 2), ["sh", "-c", 'niri msg action focus-window --id "$1" && niri msg action move-column-to-index "$2"', "sh", "42", "2"]);
    assert.equal(O.moveColArgv(42, 0), null);
    assert.equal(O.moveColArgv(null, 2), null);
});
