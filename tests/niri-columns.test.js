"use strict";
// Column map (5.60): the active workspace on the bar shows its scrolling-layout columns, sized like
// the real ones, the focused column lit — from the layout niri sends on its event stream
// (Window.layout.pos_in_scrolling_layout, 1-based [column, row]; tile_size) — no polling.
const test = require("node:test");
const assert = require("node:assert");
const N = require("../lib/niri.js");

const win = (id, ws, col, row, w, extra) => Object.assign({ id, workspace_id: ws, is_focused: false,
    layout: col === null ? { pos_in_scrolling_layout: null, tile_size: [400, 300] } : { pos_in_scrolling_layout: [col, row], tile_size: [w, 500] } }, extra || {});

test("columns of a workspace: ordered, tiles of one column together, floating left out, focus marked", () => {
    const s = { workspaces: [{ id: 1, active_window_id: 12 }, { id: 2, active_window_id: null }], windows: [
        win(10, 1, 2, 1, 800), win(11, 1, 1, 1, 600), win(12, 1, 2, 2, 820), win(13, 1, null), win(14, 2, 1, 1, 500),
        { id: 15, workspace_id: 1 } ] };   // (no layout yet: niri before 25.08 / not sent yet)
    assert.deepEqual(N.columnsOf(s, 1), [
        { index: 1, size: 600, focused: false, windowId: 11, count: 1 },
        { index: 2, size: 820, focused: true, windowId: 10, count: 2 }]);
    assert.deepEqual(N.columnsOf(s, 2).map(c => [c.index, c.focused]), [[1, false]]);
    assert.deepEqual(N.columnsOf(s, 3), []);
    assert.deepEqual(N.columnsOf({ workspaces: [], windows: [] }, 1), []);
});

test("column spans: proportional to the real widths, each at least the minimum, filling the length", () => {
    const cols = [{ size: 600 }, { size: 1200 }, { size: 600 }];
    const sp = N.columnSpans(cols, 100, 4, 2);
    assert.equal(sp.length, 3);
    assert.equal(sp[0].start, 0);
    const end = sp[2].start + sp[2].size;
    assert.ok(Math.abs(end - 100) < 0.01, "fills: " + end);
    assert.ok(Math.abs(sp[1].size - 2 * sp[0].size) < 0.01, "twice as wide");
    for (let i = 1; i < sp.length; i++) assert.ok(Math.abs(sp[i].start - (sp[i - 1].start + sp[i - 1].size + 2)) < 0.01, "gap");
    // a tiny column still shows
    const t = N.columnSpans([{ size: 10 }, { size: 5000 }], 60, 6, 2);
    assert.ok(t[0].size >= 6);
    assert.ok(Math.abs(t[1].start + t[1].size - 60) < 0.01);
    assert.deepEqual(N.columnSpans([], 60, 6, 2), []);
});
