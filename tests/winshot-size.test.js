const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

test("switcher window pictures: grabbed small (a target size), no sourceSize on the grabbed image", () => {
    const thumb = read("modules/dock/WinThumb.qml");
    const call = /picBox\.grabToImage\(([\s\S]*?)\)\)\s*\{/.exec(thumb);
    assert.ok(call, "the grab");
    assert.match(call[1], /putWinShot\([^)]*\)\s*,\s*\S/, "a target size given: " + call[1]);
    const card = read("modules/switcher/SwitcherCard.qml");
    const img = /Image\s*\{[^{}]*cell\.shot\?\.url[^{}]*\}/.exec(card);
    assert.ok(img, "the switcher's picture");
    assert.doesNotMatch(img[0], /^\s*sourceSize\s*:/m);
});
