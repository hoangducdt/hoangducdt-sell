const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/sticky.js");

const ws = [
    { id: 1, idx: 1, output: "DP-1", is_active: true },
    { id: 2, idx: 2, output: "DP-1", is_active: false },
    { id: 3, idx: 1, output: "HDMI-A-1", is_active: true },
];
const wins = [
    { id: 10, app_id: "firefox", title: "Picture-in-Picture", workspace_id: 1 },
    { id: 11, app_id: "org.telegram.desktop", title: "Telegram", workspace_id: 1 },
    { id: 12, app_id: "kitty", title: "fish", workspace_id: 1 },
    { id: 13, app_id: "Org.Telegram.Desktop", title: "Telegram", workspace_id: 3 },
];

test("rules: app_id exact (case ignored), title: substring", () => {
    const rules = S.rules(["org.telegram.desktop", "title:picture-in-picture"]);
    assert.ok(S.matches(wins[0], rules));
    assert.ok(S.matches(wins[1], rules));
    assert.ok(S.matches(wins[3], rules));
    assert.ok(!S.matches(wins[2], rules));
    assert.ok(!S.matches({ id: 1, app_id: "org.telegram.desktop.extra" }, rules));
});

test("rules: blanks, newlines, duplicates, non-strings and an empty title: dropped", () => {
    assert.deepStrictEqual(S.clean([" kitty ", "kitty", "", "a\nb", 5, null, "title:", "title: PiP "]), ["kitty", "title: PiP"]);
    assert.strictEqual(S.clean(new Array(80).fill(0).map((_, i) => "app" + i)).length, S.MAX_RULES);
    assert.deepStrictEqual(S.clean("kitty"), []);
});

test("describe: a title rule vs an app_id", () => {
    assert.deepStrictEqual(S.describe("title: Picture-in-Picture"), { byTitle: true, text: "Picture-in-Picture" });
    assert.deepStrictEqual(S.describe("kitty"), { byTitle: false, text: "kitty" });
});

test("moves: sticky windows on the output of the newly active workspace follow it", () => {
    const after = ws.map(w => w.output === "DP-1" ? Object.assign({}, w, { is_active: w.id === 2 }) : w);
    const changed = S.changedOutputs(S.activeByOutput(ws), S.activeByOutput(after));
    assert.deepStrictEqual(changed, { "DP-1": 2 });
    const rules = S.rules(["org.telegram.desktop"]);
    const m = S.moves(wins, after, changed, rules, { 12: true });
    // 11 (rule) and 12 (pinned by hand) go to ws idx 2; 13 is on another output; 10 does not match
    assert.deepStrictEqual(m, [{ id: 11, idx: 2 }, { id: 12, idx: 2 }]);
});

test("moves: nothing on the first snapshot, nothing when the active workspace did not change", () => {
    assert.deepStrictEqual(S.changedOutputs(null, S.activeByOutput(ws)), {});
    assert.deepStrictEqual(S.changedOutputs(S.activeByOutput(ws), S.activeByOutput(ws)), {});
    assert.deepStrictEqual(S.moves(wins, ws, {}, S.rules(["kitty"]), {}), []);
});

test("moves: a window already on the target, or with no workspace, stays", () => {
    const m = S.moves([{ id: 5, app_id: "kitty", workspace_id: 2 }, { id: 6, app_id: "kitty", workspace_id: null }],
                      ws, { "DP-1": 2 }, S.rules(["kitty"]), {});
    assert.deepStrictEqual(m, []);
});

test("toggle / prune of hand-pinned ids", () => {
    let ids = S.toggle({}, 7);
    assert.deepStrictEqual(ids, { 7: true });
    ids = S.toggle(ids, 8);
    assert.deepStrictEqual(S.toggle(ids, 7), { 8: true });
    assert.deepStrictEqual(S.toggle(ids, -1), ids);
    assert.deepStrictEqual(S.prune(ids, [{ id: 8 }]), { 8: true });
    const same = { 8: true };
    assert.strictEqual(S.prune(same, [{ id: 8 }]), same);
});

test("argv: one niri action per move, the window never focused", () => {
    assert.deepStrictEqual(S.argv({ id: 11, idx: 2 }),
        ["niri", "msg", "action", "move-window-to-workspace", "--window-id", "11", "--focus", "false", "2"]);
    assert.strictEqual(S.argv({ id: 11, idx: 0 }), null);
});
