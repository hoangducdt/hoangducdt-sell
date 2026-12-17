// audit 10 R5#4: the network popup left open (a Wi-Fi list looked at, then forgotten) kept its orbit
// turning and its links' sparks redrawn 25 times a second — 2.8–4.6 % of the shell's CPU, the most of
// any panel. Both pause once the pointer has been away from the popup a while; moving over it wakes them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "../modules/network/NetworkPopup.qml"), "utf8");

test("network popup: orbit and links pause when nobody has touched it a while", () => {
    const orbit = /NumberAnimation on angle \{[\s\S]*?running:([^\n]*)/.exec(src);
    assert.ok(orbit);
    assert.match(orbit[1], /\bwin\.lively\b/);
    const links = /OrbitLinks \{[\s\S]*?running:([^\n]*)/.exec(src);
    assert.ok(links);
    assert.match(links[1], /\bwin\.lively\b/);
    // every animated part tied to the popup being open: the planets, the centre's wave ring, the sound links
    for (const m of src.matchAll(/^\s*running: (win\.open\b[^\n]*)$/gm)) assert.match(m[1], /\bwin\.lively\b/, m[1]);
    assert.match(src, /property bool lively: true/);
    assert.match(src, /onTriggered: win\.lively = false/, "an idle timer puts it to rest");
    assert.match(src, /HoverHandler \{[^}]*onPointChanged: win\.wake\(\)/, "moving over the popup wakes it");
    assert.match(src, /onOpenChanged: \{\s*if \(open\) \{[^}]*wake\(\);/, "awake when it opens");
    assert.equal((src.match(/^\s*onOpenChanged:/gm) || []).length, 1, "one handler (a second: \"Property value set multiple times\")");
});
