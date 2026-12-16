// 6.60: the apps of a workspace for the "apps" workspace face — distinct, in column order, at most max.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/wsapps.js");

const w = (id, app, col, row) => ({ id, app_id: app, layout: col ? { pos_in_scrolling_layout: [col, row || 1] } : {} });

test("apps: distinct app ids in column order, floating ones last", () => {
    const r = A.apps([w(1, "kitty", 2), w(2, "firefox", 1), w(3, "kitty", 3), w(4, "mpv", 0)], 3);
    assert.deepEqual(r, { ids: ["firefox", "kitty", "mpv"], extra: 0 });
});

test("apps: more than max → the first max + how many more", () => {
    const r = A.apps([w(1, "a", 1), w(2, "b", 2), w(3, "c", 3), w(4, "d", 4), w(5, "e", 5)], 3);
    assert.deepEqual(r, { ids: ["a", "b", "c"], extra: 2 });
});

test("apps: no windows / missing app id / bad input", () => {
    assert.deepEqual(A.apps([], 3), { ids: [], extra: 0 });
    assert.deepEqual(A.apps([w(1, "", 1), w(2, null, 2)], 3), { ids: ["?"], extra: 0 });
    assert.deepEqual(A.apps(null, 3), { ids: [], extra: 0 });
});

// 6.92: a small count of a workspace's windows on its cell (bar.workspaces.windowCount)
test("countBadge: \"\" for none (or off), the number, 9+ past nine; only the faces with one cell per slot", () => {
    const W = require("../lib/wsapps.js");
    assert.equal(W.countBadge(0, "pills", true), "");
    assert.equal(W.countBadge(3, "pills", true), "3");
    assert.equal(W.countBadge(12, "numbers", true), "9+");
    assert.equal(W.countBadge(3, "pills", false), "", "off");
    assert.equal(W.countBadge(3, "apps", true), "", "the apps face shows the apps already");
    assert.equal(W.countBadge(3, "columns", true), "", "the columns face shows the columns already");
    assert.equal(W.countBadge(-1, "dots", true), "");
});
