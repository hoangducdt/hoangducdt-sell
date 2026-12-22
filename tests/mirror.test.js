const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/mirror.js");

test("pick: from the focused screen to another one, the chosen target when it is there", () => {
    assert.deepEqual(M.pick(["DP-1", "DP-3"], "DP-1", ""), { from: "DP-1", to: "DP-3" });
    assert.deepEqual(M.pick(["DP-1", "DP-3"], "DP-3", ""), { from: "DP-3", to: "DP-1" });
    assert.deepEqual(M.pick(["DP-1", "DP-3", "HDMI-A-1"], "DP-1", "HDMI-A-1"), { from: "DP-1", to: "HDMI-A-1" });
    assert.deepEqual(M.pick(["DP-1", "DP-3"], "DP-1", "HDMI-A-1"), { from: "DP-1", to: "DP-3" });
    assert.deepEqual(M.pick(["DP-1", "DP-3"], "DP-3", "DP-3"), { from: "DP-1", to: "DP-3" });
    assert.deepEqual(M.pick(["DP-1", "DP-3"], "gone", ""), { from: "DP-1", to: "DP-3" });
    assert.equal(M.pick(["DP-1"], "DP-1", ""), null);
    assert.equal(M.pick([], "", ""), null);
});

test("argv: only two different screens that exist; options from the settings", () => {
    const s = ["DP-1", "DP-3"];
    assert.deepEqual(M.argv(s, "DP-1", "DP-3", { scaling: "cover", cursor: false }, "T"),
        ["wl-mirror", "--title", "T", "--scaling", "cover", "--no-show-cursor", "--fullscreen-output", "DP-3", "DP-1"]);
    assert.ok(M.argv(s, "DP-1", "DP-3", { scaling: "x", cursor: true }, "T").join(" ").includes("--scaling fit --show-cursor"));
    for (const [a, b] of [["DP-1", "DP-1"], ["DP-1", "--freeze"], ["", "DP-3"]]) assert.equal(M.argv(s, a, b, {}, "T"), null);
});

test("giveBack: the focus returns to the window in use, but never to one on the screen that shows the mirror", () => {
    const wins = [{ id: 3, workspace_id: 1 }, { id: 4, workspace_id: 2 }], spaces = [{ id: 1, output: "DP-3" }, { id: 2, output: "DP-1" }];
    assert.deepEqual(M.giveBack(4, wins, spaces, "DP-1", "DP-3"), ["focus-window", "--id", "4"]);
    assert.deepEqual(M.giveBack(3, wins, spaces, "DP-1", "DP-3"), ["focus-monitor", "DP-1"]);
    assert.deepEqual(M.giveBack(null, wins, spaces, "DP-1", "DP-3"), ["focus-monitor", "DP-1"]);
    assert.deepEqual(M.giveBack(9, wins, spaces, "DP-1", "DP-3"), ["focus-monitor", "DP-1"]);
});

test("covers: the window already fills its screen, so fullscreen is not toggled off again", () => {
    const screen = { width: 1920, height: 1080 };
    assert.equal(M.covers({ layout: { window_size: [1920, 1080] } }, screen), true);
    assert.equal(M.covers({ layout: { window_size: [936, 1010] } }, screen), false);
    assert.equal(M.covers({}, screen), false);
    assert.equal(M.covers(null, null), false);
});
