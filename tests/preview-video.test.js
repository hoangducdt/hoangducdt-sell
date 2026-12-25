const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { execSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

test("tiles with a video preview: only the hovered one plays, or the chosen one; each player costs about 20 threads and a GPU decoder (4.38.1 R5#4)", () => {
    const picker = read("modules/settings/TilePicker.qml");
    assert.match(picker, /property bool optPlaying: root\.hot === -1 \? tile\.sel : root\.hot === tile\.index/);
    for (const f of ["modules/settings/LoginPreview.qml", "modules/settings/VideoClipPreview.qml"]) {
        const s = read(f);
        assert.match(s, /property bool playing: true/, f);
        assert.match(s, /active: root\.playing && root\.clipUrl !== ""/, f);
    }
    const bad = [];
    for (const f of execSync("git ls-files 'modules/*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n"))
        for (const m of read(f).matchAll(/preview: (?:LoginPreview|VideoClipPreview) \{[^\n]*/g))
            if (!/playing: parent\.optPlaying/.test(m[0])) bad.push(f);
    assert.deepEqual(bad, []);
});
