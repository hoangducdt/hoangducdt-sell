const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lyrics.js");

const LRC = "[ar:X]\n[00:01.50]First line\n[00:05.00][00:30.00]Chorus\n[00:10.2]Third\nnot a tag\n[01:02.345]Last";

test("parseLrc: sorted timed lines, multi-tags, ms precision, metadata ignored", () => {
    const l = L.parseLrc(LRC);
    assert.deepEqual(l.map(x => x.t), [1.5, 5, 10.2, 30, 62.345]);
    assert.deepEqual(l.map(x => x.text), ["First line", "Chorus", "Third", "Chorus", "Last"]);
    assert.deepEqual(L.parseLrc(""), []);
});

test("lineAt: index of the line being sung", () => {
    const l = L.parseLrc(LRC);
    assert.equal(L.lineAt(l, 0), -1);
    assert.equal(L.lineAt(l, 1.5), 0);
    assert.equal(L.lineAt(l, 7), 1);
    assert.equal(L.lineAt(l, 100), 4);
    assert.equal(L.lineAt([], 3), -1);
});

test("cleanTitle strips noise for searching", () => {
    assert.equal(L.cleanTitle("Song Name (Official Video) [HD]"), "Song Name");
    assert.equal(L.cleanTitle("Artist - Song ft. Other | Lyrics"), "Artist - Song");
});

test("queryUrl builds an lrclib get URL with encoded fields", () => {
    const u = L.queryUrl("Sơn Tùng", "Lạc Trôi", 245.4);
    assert.ok(u.startsWith("https://lrclib.net/api/get?"));
    assert.ok(u.includes("artist_name=S%C6%A1n%20T%C3%B9ng"));
    assert.ok(u.includes("duration=245"));
});
