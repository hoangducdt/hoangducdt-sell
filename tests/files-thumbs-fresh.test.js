const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("a picture another program just put in the folder gets its thumbnail once it is no longer too new", () => {
    const win = src("modules/apps/files/FilesWindow.qml"), go = src("files/internal/thumbs/thumbs.go");
    assert.match(win, /onDirChanged: dir => \{ if \(dir === win\.here\) \{ refresh\.restart\(\); rethumb\.restart\(\); \} \}/);
    const young = Number(/young\s*=\s*(\d+) \* time\.Second/.exec(go)[1]), again = Number(/id: rethumb; interval: (\d+)/.exec(win)[1]);
    assert.ok(again > young * 1000, `${again} ms has to be later than ${young} s`);
});
