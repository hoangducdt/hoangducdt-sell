const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/traytip.js");

test("plain: markup from the app becomes plain text, lines kept", () => {
    assert.equal(T.plain("<b>Syncing</b><br/>3 files &amp; 2 folders"), "Syncing\n3 files & 2 folders");
    assert.equal(T.plain("<p>Up to date</p><p></p><p>Last sync: 10:02</p>"), "Up to date\n\nLast sync: 10:02");
    assert.equal(T.plain("  a \t  b  "), "a b");
    assert.equal(T.plain(null), "");
});

test("plain: nested tags leave none behind; entities decoded once, after the tags", () => {
    assert.equal(T.plain("<<b>img src=x>hi"), "hi");
    assert.equal(T.plain("&lt;b&gt;not a tag&lt;/b&gt;"), "<b>not a tag</b>");
    assert.ok(!/<[a-z]/i.test(T.plain("<scr<script>ipt>alert(1)</script>")));
});

test("plain: long text is cut", () => {
    const t = T.plain("x".repeat(1000));
    assert.equal(t.length, 400);
    assert.ok(t.endsWith("…"));
});

test("info: tooltip title first, else the app's name; a description repeating it is dropped", () => {
    assert.deepEqual(T.info({ id: "discord", title: "Discord", tooltipTitle: "", tooltipDescription: "" }), { title: "Discord", body: "", app: "" });
    assert.deepEqual(T.info({ id: "nextcloud", title: "Nextcloud", tooltipTitle: "Nextcloud", tooltipDescription: "Up to date" }), { title: "Nextcloud", body: "Up to date", app: "" });
    assert.deepEqual(T.info({ id: "spotify", title: "Spotify", tooltipTitle: "Song — Artist", tooltipDescription: "Song — Artist" }), { title: "Song — Artist", body: "", app: "Spotify" });
    assert.deepEqual(T.info({ id: "app-id", title: "", tooltipTitle: "", tooltipDescription: "<i>Idle</i>" }), { title: "app-id", body: "Idle", app: "" });
    assert.deepEqual(T.info(null), { title: "", body: "", app: "" });
    // an empty Title (Electron apps): the id is a last resort for the title, never shown as the app
    assert.deepEqual(T.info({ id: "discord_status_icon_1", title: "", tooltipTitle: "Discord", tooltipDescription: "" }), { title: "Discord", body: "", app: "" });
    // the whole status in a tooltip title of several lines: first line titles it, the rest is the body
    assert.deepEqual(T.info({ id: "OneDriveGUI", title: "OneDriveGUI", tooltipTitle: "1 running - Syncing...\n\nOneDrive [SYNCING]\n  Free: 705GiB", tooltipDescription: "" }),
        { title: "1 running - Syncing...", body: "OneDrive [SYNCING]\nFree: 705GiB", app: "OneDriveGUI" });
});

test("iconSource: \"name?path=/dir\" → the file in that folder", () => {
    assert.equal(T.iconSource("image://icon/discord"), "image://icon/discord");
    assert.equal(T.iconSource("image://icon/tray-icon?path=/opt/app/icons"), "file:///opt/app/icons/tray-icon");
    assert.equal(T.iconSource(undefined), "");
});

test("arrange (6.19): own order first, hidden ones to the overflow, passive ones only when asked", () => {
    const T = require("../lib/traytip.js");
    const items = [{ id: "nm-applet", passive: false }, { id: "steam", passive: false }, { id: "discord", passive: true }, { id: "Telegram", passive: false }];
    assert.deepEqual(T.arrange(items, { order: ["telegram", "steam"], hidden: [], showPassive: true }), { shown: [3, 1, 0, 2], hidden: [] });
    assert.deepEqual(T.arrange(items, { order: [], hidden: ["steam"], showPassive: false }), { shown: [0, 3], hidden: [1] });
    assert.deepEqual(T.arrange(items, {}), { shown: [0, 1, 2, 3], hidden: [] });
    assert.deepEqual(T.arrange([], null), { shown: [], hidden: [] });
});

test("move (6.19): an id one step earlier / later in the saved order (unknown ids added in tray order)", () => {
    const T = require("../lib/traytip.js");
    assert.deepEqual(T.move(["a", "b", "c"], ["a", "b", "c"], "c", -1), ["a", "c", "b"]);
    assert.deepEqual(T.move([], ["a", "b", "c"], "a", 1), ["b", "a", "c"]);
    assert.deepEqual(T.move(["a", "b"], ["a", "b"], "a", -1), ["a", "b"]);
});

test("6.19.1 customIcon: a Material symbol or an image file per app id (case ignored); junk ignored", () => {
    const icons = { "discord": "symbol:forum", "Telegram": "/home/u/pics/tg.png", "x": "symbol:Bad Name", "y": "rel/a.png", "z": "/a\nb.png", "w": "/etc/passwd" };
    assert.deepEqual(T.customIcon(icons, "Discord"), { kind: "symbol", name: "forum" });
    assert.deepEqual(T.customIcon(icons, "telegram"), { kind: "file", url: "file:///home/u/pics/tg.png" });
    for (const id of ["x", "y", "z", "w", "none"]) assert.equal(T.customIcon(icons, id), null, id);
    assert.equal(T.customIcon(null, "discord"), null);
});

test("6.19.1 setIcon: stored under the lower-case id; empty removes", () => {
    assert.deepEqual(T.setIcon({ a: "symbol:x" }, "Discord", "symbol:forum"), { a: "symbol:x", discord: "symbol:forum" });
    assert.deepEqual(T.setIcon({ discord: "symbol:forum" }, "DISCORD", ""), {});
    assert.deepEqual(T.setIcon(undefined, "a", "symbol:b"), { a: "symbol:b" });
});
