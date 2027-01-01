const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = name => fs.readFileSync(path.join(__dirname, "../modules/apps/files", name), "utf8");

test("dragging files: both views lift one shared picture, so a tab change cannot destroy the drag", () => {
    const view = read("EntryView.qml");
    assert.equal(view.match(/DragGhost \{/g).length, 1);
    assert.equal(view.match(/onActiveChanged: active \? root\.lift\((cell|line)\.modelData, \w+\) : ghost\.drop\(\)/g).length, 2);
    assert.doesNotMatch(view, /Drag\.active/);
});

test("the picture is taken before the system drag starts, and a button let go meanwhile starts nothing", () => {
    const ghost = read("DragGhost.qml");
    assert.match(ghost, /grabToImage\(r => root\.start\(mine, r\.url\)\)/);
    assert.match(ghost, /if \(turn !== root\.turn \|\| !held\) return;/);
    assert.match(ghost, /Drag\.imageSource: picture/);
    assert.match(ghost, /visible: root\.paths\.length > 1/);
});

test("tabs take dropped files, and a tab held under the pointer opens", () => {
    const strip = read("TabStrip.qml"), win = read("FilesWindow.qml");
    assert.match(strip, /EntryDrop \{[^}]*dir: tab\.place/);
    assert.match(strip, /running: over\.containsDrag && !tab\.current/);
    assert.match(strip, /onTriggered: root\.picked\(tab\.index\)/);
    const used = win.slice(win.indexOf("TabStrip {"), win.indexOf("TabStrip {") + 900);
    assert.match(used, /onDropped: \(urls, dir\) => win\.dropIn\(urls, dir\)/);
});

test("files can be dropped on the open trash", () => {
    assert.match(read("TrashPane.qml"), /EntryDrop \{[^}]*dir: FB\.TRASH/);
});
