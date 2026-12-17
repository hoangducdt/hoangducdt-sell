// 6.32: save the open windows (app, output, workspace) and bring them back: launch what is missing,
// then move each new window to where it was (niri msg action move-window-to-monitor / -workspace).
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/winsession.js");

const workspaces = [
    { id: 1, idx: 1, name: null, output: "DP-1" }, { id: 2, idx: 2, name: "chat", output: "DP-1" },
    { id: 3, idx: 1, name: null, output: "HDMI-A-1" }
];
const windows = [
    { id: 10, app_id: "firefox", title: "News", workspace_id: 1, is_floating: false },
    { id: 11, app_id: "kitty", title: "~", workspace_id: 1, is_floating: false },
    { id: 12, app_id: "org.telegram.desktop", title: "Telegram", workspace_id: 2, is_floating: true },
    { id: 13, app_id: "kitty", title: "htop", workspace_id: 3, is_floating: false },
    { id: 14, app_id: "", title: "no id", workspace_id: 3 },
    { id: 15, app_id: "org.quickshell", title: "sell", workspace_id: 3 }
];

test("snapshot: app, output, workspace (name when it has one); no app id or the shell itself left out", () => {
    const s = W.snapshot(windows, workspaces, 1700000000000);
    assert.equal(s.version, 1);
    assert.equal(s.at, 1700000000000);
    assert.deepEqual(s.windows, [
        { app: "firefox", title: "News", output: "DP-1", ws: "1", floating: false },
        { app: "kitty", title: "~", output: "DP-1", ws: "1", floating: false },
        { app: "org.telegram.desktop", title: "Telegram", output: "DP-1", ws: "chat", floating: true },
        { app: "kitty", title: "htop", output: "HDMI-A-1", ws: "1", floating: false }
    ]);
});

test("parse: junk refused, fields cleaned", () => {
    assert.equal(W.parse("nope"), null);
    assert.equal(W.parse('{"version":2,"windows":[]}'), null);
    const p = W.parse(JSON.stringify({ version: 1, at: 5, windows: [{ app: "kitty", output: "DP-1", ws: "2" }, { app: "", ws: "1" }, { app: "a b;rm", ws: "1" }, { app: "x", ws: "../" }] }));
    assert.deepEqual(p.windows, [{ app: "kitty", title: "", output: "DP-1", ws: "2", floating: false }]);
});

test("plan: launch only what is not open already (per app, by count)", () => {
    const saved = W.snapshot(windows, workspaces, 0).windows;
    const open = [{ id: 20, app_id: "kitty" }];
    const p = W.plan(saved, open);
    assert.deepEqual(p.map(x => x.app + "@" + x.output + "/" + x.ws), ["firefox@DP-1/1", "org.telegram.desktop@DP-1/chat", "kitty@HDMI-A-1/1"]);
});

test("assign: a new window takes the first pending place of its app; expired ones dropped", () => {
    const pending = [{ app: "kitty", output: "HDMI-A-1", ws: "1", since: 1000 }, { app: "firefox", output: "DP-1", ws: "1", since: 1000 }];
    let r = W.assign(pending, { id: 30, app_id: "firefox" }, 2000);
    assert.deepEqual(r.target, { app: "firefox", output: "DP-1", ws: "1", since: 1000 });
    assert.deepEqual(r.pending.map(x => x.app), ["kitty"]);
    r = W.assign(r.pending, { id: 31, app_id: "mpv" }, 2000);
    assert.equal(r.target, null);
    r = W.assign(r.pending, { id: 32, app_id: "kitty" }, 1000 + W.WAIT + 1);
    assert.equal(r.target, null, "waited too long");
    assert.deepEqual(r.pending, []);
});

test("moveArgvs: monitor first (when another), then the workspace, focus stays", () => {
    assert.deepEqual(W.moveArgvs(30, { output: "HDMI-A-1", ws: "chat" }, "DP-1"), [
        ["niri", "msg", "action", "move-window-to-monitor", "--id", "30", "HDMI-A-1"],
        ["niri", "msg", "action", "move-window-to-workspace", "--window-id", "30", "--focus", "false", "chat"]
    ]);
    assert.deepEqual(W.moveArgvs(30, { output: "DP-1", ws: "2" }, "DP-1"), [
        ["niri", "msg", "action", "move-window-to-workspace", "--window-id", "30", "--focus", "false", "2"]
    ]);
    assert.deepEqual(W.moveArgvs(30, { output: "", ws: "" }, "DP-1"), []);
});

// audit 10 R1#14: edge cases
test("edge: empty sessions and missing workspace metadata", () => {
    assert.deepEqual(W.snapshot(null, null, 0), { version: 1, at: 0, windows: [] });
    assert.deepEqual(W.plan(null, null), []);
    assert.deepEqual(W.parse(JSON.stringify({ version: 1, windows: [null, {}, { app: "term" }, { app: "term", ws: 1 }] })),
        { version: 1, at: 0, windows: [{ app: "term", ws: "1", output: "", title: "", floating: false }] });
});

test("edge: pending windows expire just after WAIT", () => {
    const p = { app: "term", since: 10 }, win = { app_id: "term" };
    assert.deepEqual(W.assign([p], win, 10 + W.WAIT), { target: p, pending: [] });
    assert.deepEqual(W.assign([p], win, 11 + W.WAIT), { target: null, pending: [] });
    assert.deepEqual(W.assign(null, win, 10), { target: null, pending: [] });
});
