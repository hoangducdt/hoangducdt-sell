const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/niri.js");

const ws = (id, idx, output, extra) => Object.assign({ id, idx, name: null, output, is_urgent: false, is_active: false, is_focused: false, active_window_id: null }, extra);
const win = (id, ws_id, extra) => Object.assign({ id, title: "t" + id, app_id: "app" + id, workspace_id: ws_id, is_focused: false, is_floating: false, is_urgent: false }, extra);

function base() {
  let s = N.create();
  s = N.apply(s, { WorkspacesChanged: { workspaces: [ws(1, 1, "DP-1", { is_active: true, is_focused: true }), ws(2, 2, "DP-1"), ws(3, 1, "DP-3", { is_active: true })] } });
  s = N.apply(s, { WindowsChanged: { windows: [win(10, 1, { is_focused: true }), win(11, 3)] } });
  return s;
}

test("WorkspacesChanged replaces all workspaces", () => {
  let s = base();
  s = N.apply(s, { WorkspacesChanged: { workspaces: [ws(9, 1, "DP-1")] } });
  assert.deepEqual(s.workspaces.map(w => w.id), [9]);
});

test("WorkspaceActivated focused: active only on that output, focus global", () => {
  const s = N.apply(base(), { WorkspaceActivated: { id: 2, focused: true } });
  const by = id => s.workspaces.find(w => w.id === id);
  assert.equal(by(2).is_active, true);
  assert.equal(by(1).is_active, false);
  assert.equal(by(3).is_active, true);
  assert.equal(by(2).is_focused, true);
  assert.equal(by(1).is_focused, false);
  assert.equal(by(3).is_focused, false);
});

test("WorkspaceActivated unfocused keeps focus elsewhere", () => {
  const s = N.apply(base(), { WorkspaceActivated: { id: 2, focused: false } });
  assert.equal(s.workspaces.find(w => w.id === 1).is_focused, true);
  assert.equal(s.workspaces.find(w => w.id === 2).is_active, true);
});

test("WindowOpenedOrChanged adds or updates; focus moves", () => {
  let s = N.apply(base(), { WindowOpenedOrChanged: { window: win(12, 2, { is_focused: true }) } });
  assert.equal(s.windows.length, 3);
  assert.equal(N.focusedWindow(s).id, 12);
  assert.equal(s.windows.find(w => w.id === 10).is_focused, false);
  s = N.apply(s, { WindowOpenedOrChanged: { window: win(12, 2, { title: "new", is_focused: true }) } });
  assert.equal(s.windows.length, 3);
  assert.equal(N.focusedWindow(s).title, "new");
});

test("WindowClosed removes window", () => {
  const s = N.apply(base(), { WindowClosed: { id: 10 } });
  assert.deepEqual(s.windows.map(w => w.id), [11]);
  assert.equal(N.focusedWindow(s), null);
});

test("WindowFocusChanged sets or clears focus", () => {
  let s = N.apply(base(), { WindowFocusChanged: { id: 11 } });
  assert.equal(N.focusedWindow(s).id, 11);
  s = N.apply(s, { WindowFocusChanged: { id: null } });
  assert.equal(N.focusedWindow(s), null);
});

test("urgency, active window, keyboard layouts, overview", () => {
  let s = N.apply(base(), { WorkspaceUrgencyChanged: { id: 2, urgent: true } });
  assert.equal(s.workspaces.find(w => w.id === 2).is_urgent, true);
  s = N.apply(s, { WorkspaceActiveWindowChanged: { workspace_id: 1, active_window_id: 10 } });
  assert.equal(s.workspaces.find(w => w.id === 1).active_window_id, 10);
  s = N.apply(s, { KeyboardLayoutsChanged: { keyboard_layouts: { names: ["English (US)", "Vietnamese"], current_idx: 0 } } });
  s = N.apply(s, { KeyboardLayoutSwitched: { idx: 1 } });
  assert.equal(N.keyboardLayout(s), "Vietnamese");
  s = N.apply(s, { OverviewOpenedOrClosed: { is_open: true } });
  assert.equal(s.overviewOpen, true);
  s = N.apply(s, { WindowUrgencyChanged: { id: 11, urgent: true } });
  assert.equal(s.windows.find(w => w.id === 11).is_urgent, true);
});

test("unknown or malformed events leave state unchanged", () => {
  const s = base();
  assert.equal(N.apply(s, { SomethingNew: { x: 1 } }), s);
  assert.equal(N.apply(s, null), s);
  assert.equal(N.apply(s, { WorkspacesChanged: {} }), s);
  assert.equal(N.apply(s, { WindowClosed: null }), s);
});

test("parseLine tolerates garbage", () => {
  assert.equal(N.parseLine("{bad"), null);
  assert.equal(N.parseLine(""), null);
  assert.deepEqual(N.parseLine('{"Ok":1}'), { Ok: 1 });
});

test("workspacesFor filters by output and sorts by idx", () => {
  let s = N.apply(N.create(), { WorkspacesChanged: { workspaces: [ws(5, 3, "DP-1"), ws(1, 1, "DP-1"), ws(3, 1, "DP-3"), ws(2, 2, "DP-1")] } });
  assert.deepEqual(N.workspacesFor(s, "DP-1").map(w => w.id), [1, 2, 5]);
  assert.deepEqual(N.workspacesFor(s, "DP-3").map(w => w.id), [3]);
});

test("windowsOn lists windows of a workspace", () => {
  assert.deepEqual(N.windowsOn(base(), 1).map(w => w.id), [10]);
});

test("null elements in workspace/window arrays are dropped", () => {
  let s = N.apply(N.create(), { WorkspacesChanged: { workspaces: [null, ws(1, 1, "DP-1"), 5] } });
  assert.deepEqual(N.workspacesFor(s, "DP-1").map(w => w.id), [1]);
  s = N.apply(s, { WindowsChanged: { windows: [null, win(3, 1)] } });
  assert.deepEqual(s.windows.map(w => w.id), [3]);
});

test("KeyboardLayoutSwitched without idx keeps previous", () => {
  let s = N.apply(N.create(), { KeyboardLayoutsChanged: { keyboard_layouts: { names: ["A", "B"], current_idx: 1 } } });
  s = N.apply(s, { KeyboardLayoutSwitched: {} });
  assert.equal(N.keyboardLayout(s), "B");
});

test("the virtual keyboard an input method plugs in for each accented letter is not a layout change", () => {
  const to = (s, names) => N.apply(s, { KeyboardLayoutsChanged: { keyboard_layouts: { names, current_idx: 0 } } });
  let s = N.apply(N.create(), { KeyboardLayoutsChanged: { keyboard_layouts: { names: ["English (US)", "Vietnamese"], current_idx: 1 } } });
  const before = s;
  s = to(s, ["lotus-wlr-virtual-keyboard"]);
  assert.equal(s, before);
  assert.equal(N.keyboardLayout(s), "Vietnamese");
  assert.equal(to(s, [""]), before, "wtype plugs in a keyboard without a name");
  const back = N.apply(s, { KeyboardLayoutsChanged: { keyboard_layouts: { names: ["English (US)", "Vietnamese"], current_idx: 1 } } });
  assert.equal(N.keyboardLayout(back), "Vietnamese");
  assert.equal(N.keyboardLayout(to(s, ["English (US)"])), "English (US)");
  assert.equal(N.keyboardLayout(to(N.create(), ["lotus-wlr-virtual-keyboard"])), "");
});

test("WindowLayoutsChanged updates layouts of listed windows", () => {
  const lay = { tile_size: [1920, 1080] };
  const s = N.apply(base(), { WindowLayoutsChanged: { changes: [[10, lay], [999, lay]] } });
  assert.deepEqual(s.windows.find(w => w.id === 10).layout, lay);
  assert.equal(s.windows.find(w => w.id === 11).layout, undefined);
});

test("isFullscreen compares tile size to output size", () => {
  const w = { layout: { tile_size: [1920, 1080] } };
  assert.equal(N.isFullscreen(w, { width: 1920, height: 1080 }), true);
  assert.equal(N.isFullscreen({ layout: { tile_size: [1888, 976] } }, { width: 1920, height: 1080 }), false);
  assert.equal(N.isFullscreen(null, { width: 1, height: 1 }), false);
  assert.equal(N.isFullscreen(w, null), false);
});

test("mruWindows: most recently focused first, focused window first, missing timestamps last", () => {
  const ws = [
    { id: 1, focus_timestamp: { secs: 10, nanos: 0 } },
    { id: 2, focus_timestamp: { secs: 30, nanos: 5 } },
    { id: 3 },
    { id: 4, focus_timestamp: { secs: 30, nanos: 9 }, is_focused: true }
  ];
  assert.deepEqual(N.mruWindows(ws).map(w => w.id), [4, 2, 1, 3]);
  assert.deepEqual(N.mruWindows([]), []);
});

test("WindowFocusTimestampChanged updates the window's timestamp", () => {
  let s = N.apply(N.create(), { WindowsChanged: { windows: [{ id: 7, title: "a" }] } });
  s = N.apply(s, { WindowFocusTimestampChanged: { id: 7, focus_timestamp: { secs: 5, nanos: 1 } } });
  assert.deepEqual(s.windows.find(w => w.id === 7).focus_timestamp, { secs: 5, nanos: 1 });
});

test("activeWindows: windows on an output's active workspace, in column order (floating last)", () => {
  const s = {
    workspaces: [{ id: 1, output: "A", is_active: true }, { id: 2, output: "A", is_active: false }, { id: 3, output: "B", is_active: true }],
    windows: [
      { id: 5, workspace_id: 1, layout: { pos_in_scrolling_layout: [2, 1] } },
      { id: 6, workspace_id: 1, layout: { pos_in_scrolling_layout: null } },
      { id: 7, workspace_id: 1, layout: { pos_in_scrolling_layout: [1, 2] } },
      { id: 8, workspace_id: 1, layout: { pos_in_scrolling_layout: [1, 1] } },
      { id: 9, workspace_id: 2 }, { id: 10, workspace_id: 3 }
    ]
  };
  assert.deepEqual(N.activeWindows(s, "A").map(w => w.id), [8, 7, 5, 6]);
  assert.deepEqual(N.activeWindows(s, "B").map(w => w.id), [10]);
  assert.deepEqual(N.activeWindows(s, "C"), []);
});

test("event-stream restart backs off: 1 s, 2 s, 4 s … at most 30 s (audit R5#19)", () => {
    const N = require("../lib/niri.js");
    assert.deepEqual([0, 1, 2, 3, 4, 5, 10].map(N.restartDelay), [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
});

test("panels never move their screen while shown: pinnedOutput is only refreshed on hide (a latch on show looped: audit R1#12)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) {
        const s = fs.readFileSync(p, "utf8");
        if (/onVisibleChanged:\s*pinnedOutput\s*=/.test(s)) bad.push(path.relative(path.join(__dirname, ".."), p));
        if (/Niri\.workspaces\.find\(w => w\.is_focused\)\?\.output/.test(s)) bad.push(path.relative(path.join(__dirname, ".."), p) + " (use Niri.focusedOutput)");
    } } };
    walk(path.join(__dirname, "../modules"));
    assert.deepEqual(bad, []);
});

test("fullscreenOn: per output, from its active workspace's active window (not the focused one)", () => {
  const big = { layout: { tile_size: [1920, 1080] } }, small = { layout: { tile_size: [900, 1000] } };
  const s = {
    workspaces: [{ id: 1, output: "A", is_active: true, active_window_id: 5 }, { id: 2, output: "A", is_active: false, active_window_id: 9 },
                 { id: 3, output: "B", is_active: true, is_focused: true, active_window_id: 7 }, { id: 4, output: "C", is_active: true, active_window_id: null }],
    windows: [Object.assign({ id: 5, workspace_id: 1 }, big), Object.assign({ id: 9, workspace_id: 2 }, big),
              Object.assign({ id: 7, workspace_id: 3, is_focused: true }, small)]
  };
  const scr = { width: 1920, height: 1080 };
  assert.equal(N.fullscreenOn(s, "A", scr), true);
  assert.equal(N.fullscreenOn(s, "B", scr), false);
  assert.equal(N.fullscreenOn(s, "C", scr), false);
  assert.equal(N.fullscreenOn(s, "X", scr), false);
  assert.equal(N.fullscreenOn(s, "A", null), false);
});

test("events that change nothing return the same state; a change keeps the other windows' objects", () => {
  let s = base();
  const l = { pos_in_scrolling_layout: [1, 1], tile_size: [100, 200], window_size: [100, 200], tile_pos_in_workspace_view: null, window_offset_in_tile: [0, 0] };
  s = N.apply(s, { WindowLayoutsChanged: { changes: [[10, l]] } });
  assert.equal(N.apply(s, { WindowLayoutsChanged: { changes: [[10, JSON.parse(JSON.stringify(l))]] } }), s);
  assert.equal(N.apply(s, { WindowLayoutsChanged: { changes: [[99, l]] } }), s);
  const moved = N.apply(s, { WindowLayoutsChanged: { changes: [[10, Object.assign({}, l, { tile_size: [120, 200] })]] } });
  assert.notEqual(moved, s);
  assert.equal(moved.windows.find(w => w.id === 11), s.windows.find(w => w.id === 11));
  assert.equal(N.apply(s, { WindowFocusChanged: { id: 10 } }), s);
  assert.equal(N.apply(s, { WindowUrgencyChanged: { id: 11, urgent: false } }), s);
  const ts = { secs: 5, nanos: 1 };
  s = N.apply(s, { WindowFocusTimestampChanged: { id: 10, focus_timestamp: ts } });
  assert.equal(N.apply(s, { WindowFocusTimestampChanged: { id: 10, focus_timestamp: { secs: 5, nanos: 1 } } }), s);
  assert.equal(N.apply(s, { WorkspaceActiveWindowChanged: { workspace_id: 1, active_window_id: null } }), s);
  assert.equal(N.apply(s, { OverviewOpenedOrClosed: { is_open: false } }), s);
});

test("taskbarWindows: scope workspace / output / all, ordered by output, workspace index, then column", () => {
  const s = {
    workspaces: [{ id: 1, idx: 1, output: "A", is_active: true }, { id: 2, idx: 2, output: "A", is_active: false }, { id: 3, idx: 1, output: "B", is_active: true }],
    windows: [
      { id: 9, workspace_id: 2, layout: { pos_in_scrolling_layout: [1, 1] } },
      { id: 5, workspace_id: 1, layout: { pos_in_scrolling_layout: [2, 1] } },
      { id: 8, workspace_id: 1, layout: { pos_in_scrolling_layout: [1, 1] } },
      { id: 10, workspace_id: 3 },
      { id: 11, workspace_id: null }
    ]
  };
  assert.deepEqual(N.taskbarWindows(s, "A", "workspace").map(w => w.id), [8, 5]);
  assert.deepEqual(N.taskbarWindows(s, "A", "output").map(w => w.id), [8, 5, 9]);
  assert.deepEqual(N.taskbarWindows(s, "A", "all").map(w => w.id), [8, 5, 9, 10]);
  assert.deepEqual(N.taskbarWindows(s, "B", "bogus").map(w => w.id), [10]);
  assert.deepEqual(N.taskbarWindows({ workspaces: [], windows: [] }, "A", "all"), []);
});

test("newlyUrgent (6.3.1): windows that just asked for attention and are not focused", () => {
    const N = require("../lib/niri.js");
    const prev = [{ id: 1, is_urgent: false }, { id: 2, is_urgent: true }, { id: 3, is_urgent: false, is_focused: false }];
    const cur = [{ id: 1, is_urgent: true }, { id: 2, is_urgent: true }, { id: 3, is_urgent: true, is_focused: true }, { id: 4, is_urgent: true }];
    assert.deepEqual(N.newlyUrgent(prev, cur).map(w => w.id), [1, 4]);
    assert.deepEqual(N.newlyUrgent(cur, cur), []);
    assert.deepEqual(N.newlyUrgent(null, null), []);
});

test("layoutShort (6.17): the two-letter layout name the bar chip and the lock screen show", () => {
    const N = require("../lib/niri.js");
    assert.equal(N.layoutShort("English (US)"), "EN");
    assert.equal(N.layoutShort("Vietnamese"), "VI");
    assert.equal(N.layoutShort(""), "");
});
