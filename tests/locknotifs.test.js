const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/locknotifs.js");
const LL = require("../sddm/hoangducdt/layout.js");

const H = [   // newest first, like Notifs.history
    { id: 5, appName: "Mail", appIcon: "mail", summary: "Bill due", body: "Pay 300k <b>today</b>", time: 5000 },
    { id: 4, appName: "Chat", appIcon: "chat", summary: "An", body: "hi", time: 4000 },
    { id: 3, appName: "Mail", appIcon: "mail", summary: "Old news", body: "", time: 3000 },
    { id: 2, appName: "Chat", appIcon: "chat", summary: "Before lock", body: "x", time: 1000 }
];

test("rows: only what came after the lock; content shown as is (markup stripped), newest first, at most max", () => {
    const r = N.rows(H, 2000, { content: "show", max: 2 });
    assert.deepEqual(r.items.map(x => x.ids), [[5], [4]]);
    assert.equal(r.items[0].title, "Bill due");
    assert.equal(r.items[0].body, "Pay 300k today");
    assert.equal(r.items[0].app, "Mail");
    assert.equal(r.more, 1);          // the third one after the lock is not shown
    assert.equal(r.total, 3);
});

test("rows: content hidden → one row per app with its count, no summary / body", () => {
    const r = N.rows(H, 2000, { content: "app", max: 4 });
    assert.deepEqual(r.items.map(x => [x.app, x.count, x.ids]), [["Mail", 2, [5, 3]], ["Chat", 1, [4]]]);
    assert.equal(r.items[0].title, "");
    assert.equal(r.items[0].body, "");
    assert.equal(r.items[0].time, 5000);
});

test("rows: count only → a single row with the total, no app names", () => {
    const r = N.rows(H, 2000, { content: "count" });
    assert.equal(r.items.length, 1);
    assert.equal(r.items[0].count, 3);
    assert.equal(r.items[0].app, "");
    assert.deepEqual(r.items[0].ids, [5, 4, 3]);
    assert.deepEqual(N.rows(H, 9999, { content: "count" }).items, []);
});

test("rows: bad input and defaults", () => {
    assert.deepEqual(N.rows(null, 0, null), { items: [], total: 0, more: 0 });
    assert.equal(N.rows(H, 0, {}).items.length, 2);                  // default: app (Mail, Chat), max 4
    assert.equal(N.rows(H, 0, { content: "show", max: 99 }).items.length, 4);   // max clamped to 8
});

test("layout: notifs is a lock-only widget with its options normalised", () => {
    assert.ok(LL.TYPES.includes("notifs"));
    assert.ok(LL.lockOnly("notifs"));
    const l = LL.normalize({ widgets: [{ id: "n", type: "notifs", x: 0.5, y: 0.8, opts: { content: "bogus", max: 50, actions: "yes" } }] });
    const w = l.widgets.find(x => x.type === "notifs");
    assert.equal(w.opts.content, "app");
    assert.equal(w.opts.max, 8);
    assert.equal(w.opts.actions, true);
});

test("rows: nested / broken tags leave no markup behind (CodeQL js/incomplete-multi-character-sanitization)", () => {
    const r = N.rows([{ id: 1, appName: "X", summary: "<<b>script>alert(1)<</b>/script>", body: "a <i>b</i> &amp; c", time: 1 }], 0, { content: "show" });
    assert.ok(!/<\s*script/i.test(r.items[0].title), r.items[0].title);
    assert.equal(r.items[0].body, "a b & c");
    const e = N.rows([{ id: 2, appName: "X", summary: "&lt;script&gt;alert(1)&lt;/script&gt;", body: "", time: 1 }], 0, { content: "show" });
    assert.ok(!/<\s*script/i.test(e.items[0].title), e.items[0].title);     // entities decoded before the tags go
});
