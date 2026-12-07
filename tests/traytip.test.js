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
